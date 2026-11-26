/**
 * A biblioteca dos modelos (12/11/2026): o link do fornecedor da embalagem (decisão 6.8 da dona: opcional, só http e
 * https) e a conta do insumo pela quantidade da compra (decisão 6.5: 5 kg por R$ 25 → 500 g custam R$ 2,50).
 */
// Cópia de src/dominio/biblioteca.test.ts das Encomendas, sem o teste "a embalagem guarda o link conferido": ele usa os
// repositórios locais (`criarRepositoriosLocais`), que não existem no Regra+ (o servidor confere o link ao gravar).
import { describe, expect, it } from 'vitest';
import { custoProporcional, precoPorUnidade, validarInsumo } from '@/encomendas/dominio/insumos';
import { linkDoFornecedorConferido, METODOS_DA_BIBLIOTECA } from '@/encomendas/dominio/biblioteca';

describe('o link do fornecedor', () => {
  it('aceita só http e https (e o vazio); recusa javascript:, data:, ftp: e o texto solto', () => {
    expect(linkDoFornecedorConferido('  https://loja.exemplo.com/caixa?x=1 ')).toBe('https://loja.exemplo.com/caixa?x=1');
    expect(linkDoFornecedorConferido('http://exemplo.com')).toBe('http://exemplo.com');
    expect(linkDoFornecedorConferido('')).toBe('');
    expect(linkDoFornecedorConferido(undefined)).toBe('');
    for (const ruim of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,oi', 'ftp://x.com', 'loja.com', 'https://a b.com', 42])
      expect(linkDoFornecedorConferido(ruim), String(ruim)).toBeUndefined();
  });
});

describe('o insumo pela quantidade da compra', () => {
  it('5 kg por R$ 25: 500 g custam R$ 2,50; unidades de medidas diferentes não se misturam', () => {
    const insumo = { unidade: 'kg' as const, precoPorEmbalagem: 25, quantidadeNaEmbalagem: 5 };
    expect(precoPorUnidade(insumo)).toBe(5);
    expect(custoProporcional(insumo, 500, 'g')).toBeCloseTo(2.5);
    expect(() => custoProporcional(insumo, 1, 'L')).toThrow();
    expect(validarInsumo({ nome: 'Farinha', categoria: '', unidade: 'kg', quantidadeNaEmbalagem: 0, precoPorEmbalagem: 25, alertaQuando: 'atingir' }, [])).toContain(
      'A quantidade na embalagem precisa ser maior que zero.',
    );
  });
});

describe('a lista fechada da biblioteca', () => {
  it('nada de pedidos, clientes, equipe, estoque, inventário, "Não uso" nem configuração gravada', () => {
    for (const proibido of ['pedidos.', 'contas.', 'usuarios.', 'entregadores.', 'estoque.', 'compras.', 'cupons.', 'identidade.', 'veiculos.'])
      expect(METODOS_DA_BIBLIOTECA.some((m) => m.startsWith(proibido)), proibido).toBe(false);
    expect(METODOS_DA_BIBLIOTECA).not.toContain('configuracao.salvar');
    expect(METODOS_DA_BIBLIOTECA).not.toContain('importacao.aplicarEstoque');
    expect(METODOS_DA_BIBLIOTECA).toContain('configuracao.obter');
  });
});
