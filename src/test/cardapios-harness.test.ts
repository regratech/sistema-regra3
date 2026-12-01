// Cardápios (parte 2, Task 9): os dados de exemplo da prévia (harness-cardapios.html) montam com o catálogo real, passam pelo
// servidor em memória e a prévia não entra na build nem fala com o Supabase.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { cardapioSchema } from '@/cardapios/nucleo/modelo';
import { catalogoGravado } from '@/cardapios/testes/catalogo-gravado';
import { criarServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import {
  BUFFET_DE_EXEMPLO, cardapiosDeExemplo, cardapiosDoBuffetDeExemplo, ID_DA_PROPOSTA, ID_DO_ALMOCO, ID_DO_CARDAPIO_DO_BUFFET, ID_DO_COFFEE,
} from '../__harness_cardapios_dados';

const catalogo = catalogoGravado();

describe('dados de exemplo da prévia dos cardápios', () => {
  it('são dois cardápios prontos com itens e uma proposta de cliente, todos válidos', () => {
    const cardapios = cardapiosDeExemplo(catalogo);
    expect(cardapios.map((c) => c.id)).toEqual([ID_DO_ALMOCO, ID_DO_COFFEE, ID_DA_PROPOSTA]);
    expect(cardapios.map((c) => c.uso)).toEqual(['base', 'base', 'cliente']);
    for (const cardapio of cardapios) {
      expect(cardapioSchema.safeParse(cardapio).success).toBe(true);
      expect(cardapio.secoes.flatMap((s) => s.itens).length).toBeGreaterThan(3);
    }
    expect(cardapios[2]).toMatchObject({ baseId: ID_DO_ALMOCO, evento: { cliente: 'Ana e Léo' } });
    expect(cardapios[2].ultimoCalculo?.total).toBeGreaterThan(0);
  });

  it('o servidor em memória lista os exemplos e o buffet de exemplo tem o cardápio dele', async () => {
    const servidor = criarServidorEmMemoria({ catalogo, cardapios: cardapiosDeExemplo(catalogo) });
    const lista = (await (await servidor.app.request('/api/cardapios')).json()) as { cardapios: { id: string }[] };
    expect(lista.cardapios.map((c) => c.id).sort()).toEqual([ID_DA_PROPOSTA, ID_DO_ALMOCO, ID_DO_COFFEE].sort());
    expect(cardapiosDoBuffetDeExemplo(catalogo).map((c) => c.id)).toEqual([ID_DO_CARDAPIO_DO_BUFFET]);
    expect(BUFFET_DE_EXEMPLO.empresa_id).toBe('buffet-sabor');
  });

  // Varre o src inteiro: sob carga passa dos 5 s do padrão
  it('a prévia fica fora da build, não importa os repositórios do Supabase e nenhum outro arquivo a importa', () => {
    const vite = readFileSync('vite.config.ts', 'utf8');
    expect(vite).not.toMatch(/harness/);
    for (const arquivo of ['src/__harness_cardapios.tsx', 'src/__harness_cardapios_dados.ts']) {
      expect(readFileSync(arquivo, 'utf8')).not.toMatch(/repositorios-supabase|integrations\/supabase/);
    }
    // Nada do app (nem os testes, fora este) puxa a prévia: ela só entra pelo harness-cardapios.html
    const importadores = (pasta: string): string[] =>
      readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
        const caminho = join(pasta, entrada.name);
        if (entrada.isDirectory()) return importadores(caminho);
        const ehTeste = entrada.name === 'cardapios-harness.test.ts' || entrada.name.startsWith('__harness_cardapios');
        return /.(ts|tsx)$/.test(entrada.name) && !ehTeste && readFileSync(caminho, 'utf8').includes('__harness_cardapios') ? [caminho] : [];
      });
    expect(importadores('src')).toEqual([]);
  }, 20_000);
});
