// Cardápios (parte 2, Task 9; parte 3, Task 5): os dados de exemplo da prévia (harness-cardapios.html) montam com o catálogo real, passam pelo
// servidor em memória e a prévia não entra na build nem fala com o Supabase.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { cardapioSchema } from '@/cardapios/nucleo/modelo';
import { catalogoGravado } from '@/cardapios/testes/catalogo-gravado';
import { criarServidorEmMemoria } from '@/cardapios/testes/repositorios-em-memoria';
import {
  BUFFET_DE_EXEMPLO, cardapiosDeExemplo, cardapiosDoBuffetDeExemplo, ID_DA_PROPOSTA, ID_DA_PROPOSTA_NOVA, ID_DO_ALMOCO, ID_DO_BAR,
  ID_DO_CARDAPIO_DO_BUFFET, ID_DO_COFFEE,
} from '../__harness_cardapios_dados';
import { FOTO_FRIA, FOTO_QUENTE, IMAGENS_DA_PREVIA, LOGO_DA_REGRA3, LOGO_DO_SABOR } from '../__harness_cardapios_imagens';

const catalogo = catalogoGravado();

describe('dados de exemplo da prévia dos cardápios', () => {
  it('são três cardápios prontos com itens e duas propostas de cliente, todos válidos', () => {
    const cardapios = cardapiosDeExemplo(catalogo);
    expect(cardapios.map((c) => c.id)).toEqual([ID_DO_ALMOCO, ID_DO_COFFEE, ID_DO_BAR, ID_DA_PROPOSTA, ID_DA_PROPOSTA_NOVA]);
    expect(cardapios.map((c) => c.uso)).toEqual(['base', 'base', 'base', 'cliente', 'cliente']);
    for (const cardapio of cardapios) {
      expect(cardapioSchema.safeParse(cardapio).success).toBe(true);
      expect(cardapio.secoes.flatMap((s) => s.itens).length).toBeGreaterThan(3);
    }
    const [, coffee, bar, completa, nova] = cardapios;
    expect(coffee.proposta.templateId).toBeNull();
    expect(bar.proposta.templateId).toBe('modelo-bar');
    expect(completa).toMatchObject({ baseId: ID_DO_ALMOCO, convidados: 80, evento: { cliente: 'Ana e Léo', horario: '19:00', horarioFim: '23:30' } });
    expect(completa.ultimoCalculo?.total).toBeGreaterThan(0);
    // A proposta nova ainda não tem cliente nem convidados: abre no passo Cliente
    expect(nova).toMatchObject({ baseId: ID_DO_ALMOCO, convidados: null, evento: {} });
  });

  it('o almoço é o Modelo 01 completo (fotos nos espaços e nos títulos) e a proposta completa leva dois adicionais, um com foto', () => {
    const [almoco, , bar, completa] = cardapiosDeExemplo(catalogo);
    expect(almoco.proposta.templateId).toBe('modelo-01');
    expect(Object.keys(almoco.proposta.fotos).sort()).toEqual(['capa', 'evento', 'historia', 'investimento', 'saudacao1', 'saudacao2', 'saudacao3', 'sobreNos']);
    expect(almoco.proposta.momentos.length).toBeGreaterThan(0);
    for (const momento of almoco.proposta.momentos) expect(momento.fotos.filter((foto) => foto !== '')).toHaveLength(3);
    expect(Object.keys(bar.proposta.fotos).sort()).toEqual(['capa', 'evento']);
    expect(completa.adicionaisEscolhidos).toHaveLength(2);
    expect(Object.values(completa.proposta.adicionais).filter((a) => a.foto === FOTO_FRIA)).toHaveLength(1);
  });

  it('as fotos e os logos da prévia são PNG de verdade e cada cardápio só aponta para arquivos que existem', () => {
    expect(Object.keys(IMAGENS_DA_PREVIA).sort()).toEqual([FOTO_QUENTE, FOTO_FRIA, LOGO_DA_REGRA3, LOGO_DO_SABOR].sort());
    for (const base64 of Object.values(IMAGENS_DA_PREVIA)) {
      expect([...Buffer.from(base64, 'base64').subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    }
    const arquivos = new Set(Object.keys(IMAGENS_DA_PREVIA));
    for (const cardapio of [...cardapiosDeExemplo(catalogo), ...cardapiosDoBuffetDeExemplo(catalogo)]) {
      const usados = [
        ...Object.values(cardapio.proposta.fotos),
        ...cardapio.proposta.momentos.flatMap((momento) => momento.fotos),
        ...Object.values(cardapio.proposta.adicionais).flatMap((adicional) => (adicional.foto ? [adicional.foto] : [])),
      ].filter((arquivo) => arquivo !== '');
      for (const arquivo of usados) expect(arquivos.has(arquivo)).toBe(true);
    }
  });

  it('o servidor em memória lista os exemplos e o buffet de exemplo tem o cardápio dele', async () => {
    const servidor = criarServidorEmMemoria({ catalogo, cardapios: cardapiosDeExemplo(catalogo) });
    const lista = (await (await servidor.app.request('/api/cardapios')).json()) as { cardapios: { id: string }[] };
    expect(lista.cardapios.map((c) => c.id).sort()).toEqual([ID_DA_PROPOSTA, ID_DA_PROPOSTA_NOVA, ID_DO_ALMOCO, ID_DO_BAR, ID_DO_COFFEE].sort());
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
