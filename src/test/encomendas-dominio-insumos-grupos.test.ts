import { describe, expect, it } from 'vitest';
import { CATEGORIA_DAS_RECEITAS, GRUPOS_PRINCIPAIS, grupoPrincipal, gruposPrincipais, type Insumo } from '@/encomendas/dominio/insumos';

const base = (extra: Partial<Insumo> & { id: string; nome: string }): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: false,
  saldo: 0,
  ...extra,
});
describe('os grupos principais das categorias (5.3)', () => {
  it('cada categoria guardada cai num grupo só de mostrar; o que não se conhece vai para Outros', () => {
    expect(GRUPOS_PRINCIPAIS).toEqual([
      'Hortifruti',
      'Carnes e Peixes',
      'Laticínios e Frios',
      'Secos e Mercearia',
      'Panificação e Confeitaria',
      'Bebidas',
      'Congelados',
      'Outros',
    ]);
    const casos: [string, string][] = [
      ['HORTIFRUTI', 'Hortifruti'],
      ['FLORES', 'Hortifruti'],
      ['BOVINO', 'Carnes e Peixes'],
      ['AVES', 'Carnes e Peixes'],
      ['SUÍNO', 'Carnes e Peixes'],
      ['OVINO', 'Carnes e Peixes'],
      ['PEIXES / FRUTOS DO MAR', 'Carnes e Peixes'],
      ['LATICÍNIOS', 'Laticínios e Frios'],
      ['EMBUTIDOS', 'Laticínios e Frios'],
      ['SECOS', 'Secos e Mercearia'],
      ['AZEITES, ÓLEOS E TEMPEROS', 'Secos e Mercearia'],
      ['MASSAS', 'Secos e Mercearia'],
      ['DRY GOODS', 'Secos e Mercearia'],
      ['GELÉIAS', 'Secos e Mercearia'],
      ['PANIFICAÇÃO', 'Panificação e Confeitaria'],
      ['CONFEITARIA', 'Panificação e Confeitaria'],
      ['MASSA BASE', 'Panificação e Confeitaria'],
      ['BEBIDAS ALC', 'Bebidas'],
      ['BEBIDAS NÃO ALC', 'Bebidas'],
      ['BEBIDAS NÃO ALC CONGELADA', 'Bebidas'],
      ['CONGELADOS', 'Congelados'],
      ['FRUTA/POLPA CONGELADA', 'Congelados'],
      ['LEGUMES/VERDURAS CONG', 'Congelados'],
      ['SORVETES', 'Congelados'],
      ['SNACKS', 'Outros'],
      ['ESPECIAIS', 'Outros'],
      [CATEGORIA_DAS_RECEITAS, 'Outros'],
      ['', 'Outros'],
      ['UMA CATEGORIA NOVA', 'Outros'],
    ];
    for (const [categoria, grupo] of casos) expect([categoria, grupoPrincipal(categoria)]).toEqual([categoria, grupo]);
  });

  it('os grupos em uso, na ordem fixa, com a contagem e as categorias guardadas de cada um', () => {
    const insumos = [
      base({ id: '1', nome: '1', categoria: 'SECOS' }),
      base({ id: '2', nome: '2', categoria: 'MASSAS' }),
      base({ id: '3', nome: '3', categoria: 'HORTIFRUTI' }),
      base({ id: '4', nome: '4', categoria: 'Secos' }),
      base({ id: '5', nome: '5', categoria: '' }),
    ];
    const grupos = gruposPrincipais(insumos);
    expect(grupos.map((g) => [g.nome, g.quantidade])).toEqual([
      ['Hortifruti', 1],
      ['Secos e Mercearia', 3],
      ['Outros', 1],
    ]);
    expect(grupos[1].categorias.map((c) => [c.chave, c.quantidade])).toEqual([
      ['massas', 1],
      ['secos', 2],
    ]);
  });
});
