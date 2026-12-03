import { describe, expect, it, vi } from 'vitest';
import {
  conjuntoDoProprio,
  conjuntosPropriosValidos,
  CONTRASTE_MINIMO,
  contraste,
  corHexValida,
  derivarCores,
  errosDaIdentidade,
  errosDoConjuntoProprio,
  hexParaHsl,
  hslParaHex,
  hslParaRgb,
  MENSAGEM_CONJUNTO_DESCONHECIDO,
  MENSAGEM_COR_INVALIDA,
  MENSAGEM_NOME_DO_CONJUNTO,
  MENSAGEM_NOME_LONGO_DO_CONJUNTO,
  MENSAGEM_NOME_REPETIDO_DO_CONJUNTO,
  paresDeContraste,
  problemasDeContraste,
  resolverConjunto,
  type ConjuntoProprio,
} from '@/encomendas/dominio/identidade-visual';

// O logo e a capa usam o endereço da loja da entrada (dados/midias.ts), que importa o cliente do Supabase.
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

vi.setConfig({ testTimeout: 20_000 });

const matiz = (cor: string) => Number.parseFloat(cor.split(' ')[0]);
const luz = (cor: string) => Number.parseFloat(cor.split(' ')[2]);

describe('cores derivadas da cor principal de um conjunto próprio', () => {
  it('HEX e HSL vão e voltam', () => {
    expect(hexParaHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexParaHsl('#FFFFFF')).toEqual({ h: 0, s: 0, l: 100 });
    for (const cor of ['#a87a2a', '#8a2f3b', '#1b5e74', '#000000', '#5e6f3a']) {
      const { h, s, l } = hexParaHsl(cor);
      const [r, g, b] = hslParaRgb(`${h} ${s}% ${l}%`).map((v) => Math.round(v * 255));
      expect([r, g, b]).toEqual([1, 3, 5].map((i) => Number.parseInt(cor.slice(i, i + 2), 16)));
    }
    expect(corHexValida('#A87a2a')).toBe(true);
    for (const ruim of ['a87a2a', '#a87a2', '#a87a2g', 'vermelho', '', 12, null]) expect(corHexValida(ruim)).toBe(false);
  });

  it('qualquer cor escolhida dá um conjunto que passa na conferência de contraste, no claro e no escuro (matizes, saturações e luzes)', () => {
    let conferidas = 0;
    for (let h = 0; h < 360; h += 20) {
      for (const s of [0, 30, 65, 100]) {
        for (let l = 0; l <= 100; l += 10) {
          const cor = hslParaHex(`${h} ${s}% ${l}%`);
          const derivadas = derivarCores(cor);
          const conjunto = { id: 'x', nome: 'x', claro: derivadas.claro, escuro: derivadas.escuro };
          expect(problemasDeContraste(conjunto), `${cor}: ${JSON.stringify(problemasDeContraste(conjunto)[0])}`).toEqual([]);
          expect(paresDeContraste(conjunto).every((p) => p.contraste >= CONTRASTE_MINIMO)).toBe(true);
          conferidas++;
        }
      }
    }
    expect(conferidas).toBe(18 * 4 * 11);
  });

  it('cores do dia a dia e os extremos também passam (branco, preto, amarelo vivo, rosa claro, o dourado do Gerador)', () => {
    for (const cor of ['#ffffff', '#000000', '#ffe600', '#ffc0cb', '#a87a2a', '#00ff00', '#0000ff', '#ff0000', '#808080', '#f5f5dc']) {
      expect(problemasDeContraste({ id: 'x', nome: 'x', ...derivarCores(cor) }), cor).toEqual([]);
    }
  });

  it('uma cor que já é legível fica como foi escolhida, sem aviso de ajuste', () => {
    const vinho = derivarCores('#8A2F3B');
    expect(vinho.ajustada).toBe(false);
    expect(vinho.corUsada).toBe('#8a2f3b');
    expect(hslParaHex(vinho.claro.destaque)).toBe('#8a2f3b');
    expect(vinho.claro.sobreDestaque).toBe('0 0% 100%');
    // o destaque forte (mouse em cima, links) é o mesmo matiz, mais escuro
    expect(luz(vinho.claro.destaqueForte)).toBeLessThan(luz(vinho.claro.destaque));
    expect(matiz(vinho.claro.destaqueForte)).toBe(matiz(vinho.claro.destaque));
  });

  it('uma cor clara demais é escurecida o mínimo para passar, mantendo o matiz, e o ajuste é avisado', () => {
    const amarelo = derivarCores('#ffe600');
    expect(amarelo.ajustada).toBe(true);
    expect(amarelo.corUsada).not.toBe('#ffe600');
    expect(amarelo.corUsada).toBe(hslParaHex(amarelo.claro.destaque));
    expect(matiz(amarelo.claro.destaque)).toBeCloseTo(hexParaHsl('#ffe600').h, 0);
    expect(contraste('0 0% 100%', amarelo.claro.destaque)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
    // o mínimo: um ponto de luz a mais já não passaria (texto branco no botão ou a cor como texto sobre a página)
    const [h, s, l] = amarelo.claro.destaque.split(' ').map((p) => Number.parseFloat(p));
    const umPoucoMaisClara = `${h} ${s}% ${l + 1}%`;
    expect(Math.min(contraste('0 0% 100%', umPoucoMaisClara), contraste(umPoucoMaisClara, '40 38% 97%'))).toBeLessThan(CONTRASTE_MINIMO);
    // a cor já ajustada, escolhida de novo, não muda mais
    expect(derivarCores(amarelo.corUsada).ajustada).toBe(false);
  });

  it('no tema escuro a cor é clareada (sem aviso) e o texto do botão é escuro', () => {
    const vinho = derivarCores('#8a2f3b');
    expect(luz(vinho.escuro.destaque)).toBeGreaterThan(luz(vinho.claro.destaque));
    expect(luz(vinho.escuro.sobreDestaque)).toBeLessThan(10);
    expect(contraste(vinho.escuro.sobreDestaque, vinho.escuro.destaque)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
    // preto: no claro fica preto (texto branco), no escuro vira um cinza legível
    const preto = derivarCores('#000000');
    expect(preto.ajustada).toBe(false);
    expect(luz(preto.claro.destaqueForte)).toBeGreaterThan(0);
    expect(luz(preto.escuro.destaque)).toBeGreaterThan(40);
  });
});

describe('regras dos conjuntos próprios', () => {
  const meu: ConjuntoProprio = { id: 'c1', nome: 'Rosa da Casa', cor: '#b03060' };

  it('o conjunto próprio vira um conjunto completo; o id escolhido resolve entre os prontos e os próprios', () => {
    expect(conjuntoDoProprio(meu)).toEqual({ id: 'c1', nome: 'Rosa da Casa', claro: derivarCores('#b03060').claro, escuro: derivarCores('#b03060').escuro });
    expect(resolverConjunto('c1', [meu]).nome).toBe('Rosa da Casa');
    expect(resolverConjunto('vinho', [meu]).nome).toBe('Vinho');
    expect(resolverConjunto('c1').id).toBe('ocre'); // sem a lista, um id desconhecido volta ao padrão
    expect(resolverConjunto('apagado', [meu]).id).toBe('ocre');
  });

  it('nome obrigatório, de até 40 letras e sem repetir o de outro conjunto (pronto ou próprio); cor em HEX', () => {
    expect(errosDoConjuntoProprio({ nome: 'Azul do Mar', cor: '#1b5e74' }, [meu])).toEqual([]);
    expect(errosDoConjuntoProprio({ nome: '  ', cor: '#1b5e74' })).toEqual([MENSAGEM_NOME_DO_CONJUNTO]);
    expect(errosDoConjuntoProprio({ nome: 'x'.repeat(41), cor: '#1b5e74' })).toEqual([MENSAGEM_NOME_LONGO_DO_CONJUNTO]);
    expect(errosDoConjuntoProprio({ nome: ' vinho ', cor: '#1b5e74' })).toEqual([MENSAGEM_NOME_REPETIDO_DO_CONJUNTO]);
    expect(errosDoConjuntoProprio({ nome: 'rosa da casa', cor: '#1b5e74' }, [meu])).toEqual([MENSAGEM_NOME_REPETIDO_DO_CONJUNTO]);
    // editar o próprio conjunto mantendo o nome pode
    expect(errosDoConjuntoProprio({ id: 'c1', nome: 'Rosa da Casa', cor: '#1b5e74' }, [meu])).toEqual([]);
    for (const cor of ['1b5e74', '#12', 'azul', undefined, 7]) expect(errosDoConjuntoProprio({ nome: 'Azul', cor })).toEqual([MENSAGEM_COR_INVALIDA]);
    expect(errosDoConjuntoProprio({})).toEqual([MENSAGEM_NOME_DO_CONJUNTO, MENSAGEM_COR_INVALIDA]);
  });

  it('a identidade aceita um conjunto pronto ou um conjunto próprio guardado; qualquer outro id é recusado', () => {
    expect(errosDaIdentidade({ conjunto: 'c1' }, [meu])).toEqual([]);
    expect(errosDaIdentidade({ conjunto: 'grafite' }, [meu])).toEqual([]);
    expect(errosDaIdentidade({ conjunto: 'c1' })).toEqual([MENSAGEM_CONJUNTO_DESCONHECIDO]);
    expect(errosDaIdentidade({ conjunto: 'c2' }, [meu])).toEqual([MENSAGEM_CONJUNTO_DESCONHECIDO]);
  });

  it('o que vier estragado do armazenamento fica de fora', () => {
    expect(conjuntosPropriosValidos([meu, { id: 'x', nome: 'Sem Cor' }, { id: '', nome: 'Sem Id', cor: '#000000' }, null, { id: 'y', nome: 'Maiúsculas', cor: '#ABCDEF' }])).toEqual([
      meu,
      { id: 'y', nome: 'Maiúsculas', cor: '#abcdef' },
    ]);
    expect(conjuntosPropriosValidos('nada')).toEqual([]);
  });
});
