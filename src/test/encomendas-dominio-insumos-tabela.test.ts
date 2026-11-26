import { describe, expect, it } from 'vitest';
import { RECEITAS } from '@/test/fixtures-encomendas/semente';
import {
  aplicarPrecosAntigos,
  atualizarInsumo,
  CATEGORIA_DAS_RECEITAS,
  custoLiquido,
  dadosComPrecoDeCompra,
  dadosComUnidade,
  gruposDeInsumos,
  insumosDasReceitas,
  novoInsumo,
  precoBase,
  rendimentoPercentual,
  situacaoDoPreco,
  tabelaDePrecosDosInsumos,
  temFC,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
} from '@/encomendas/dominio/insumos';

const farinha: Insumo = { id: 'farinha', nome: 'Farinha de trigo', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir', precoDefinido: true, saldo: 0 };
const dados: DadosDoInsumo = { nome: 'Açúcar', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 25, quantidadeNaEmbalagem: 5, alertaQuando: 'atingir' };
const semPreco: Insumo = { id: 'penne', codigo: 'MPMS002', nome: 'Penne', categoria: 'MASSAS', unidade: 'kg', fc: 0.54, precoPorEmbalagem: 0, quantidadeNaEmbalagem: 1, semPreco: true, alertaQuando: 'atingir', precoDefinido: false, saldo: 0 };
const deBase: Insumo = { id: 'espaguete', codigo: 'MPMS001', nome: 'Espaguete', categoria: 'MASSAS', unidade: 'kg', fc: 1.02, precoPorEmbalagem: 6.98, quantidadeNaEmbalagem: 1, precoDeBase: { fonte: 'Mercado', data: '2026-10-10' }, alertaQuando: 'atingir', precoDefinido: false, saldo: 0 };

describe('a tabela da dona: Fator de correção, Rendimento e custo Líquido', () => {
  it('as linhas do modelo dela: Espaguete 6,98 × 1,02 = 7,12 (98%) e Penne 6,00 × 0,54 = 3,24 (185%)', () => {
    expect(custoLiquido(6.98, 1.02)).toBe(7.12);
    expect(rendimentoPercentual(1.02)).toBe(98);
    expect(custoLiquido(6, 0.54)).toBe(3.24);
    expect(rendimentoPercentual(0.54)).toBe(185);
    expect(custoLiquido(10, 1)).toBe(10);
    expect(rendimentoPercentual(1)).toBe(100);
  });
  it('"Sem FC": FC ausente ou zero não é um fator (nunca se presume 1)', () => {
    expect([temFC({ fc: 1.02 }), temFC({ fc: 0.54 })]).toEqual([true, true]);
    expect([temFC({}), temFC({ fc: 0 }), temFC({ fc: Number.NaN })]).toEqual([false, false, false]);
    expect(validarInsumo({ ...dados, fc: 0 })).toContain('O fator de correção precisa ser maior que zero.');
    expect(validarInsumo({ ...dados, fc: 0.54 })).toEqual([]);
  });
});

describe('Sem preço, Preço de Base e Preço ajustado', () => {
  it('a situação do preço', () => {
    expect([situacaoDoPreco(semPreco), situacaoDoPreco(deBase), situacaoDoPreco(farinha)]).toEqual(['sem', 'base', 'ajustado']);
    // o preço que veio das receitas da planilha dela não é "de base"
    expect(situacaoDoPreco(insumosDasReceitas(RECEITAS)[0])).toBe('ajustado');
  });
  it('insumo novo sem preço nasce "Sem preço" e não vale em conta nenhuma; com preço, é da dona', () => {
    const novo = novoInsumo({ nome: 'Fusilli', categoria: '', unidade: 'kg', precoPorEmbalagem: 0, quantidadeNaEmbalagem: 1, semPreco: true, fc: 1.02, alertaQuando: 'atingir' }, []);
    expect(novo).toMatchObject({ semPreco: true, precoDefinido: false, precoPorEmbalagem: 0, fc: 1.02 });
    expect(validarInsumo({ nome: 'Fusilli', categoria: '', unidade: 'kg', quantidadeNaEmbalagem: 1, semPreco: true })).toEqual([]);
    expect(validarInsumo({ nome: 'Fusilli', categoria: '', unidade: 'kg', quantidadeNaEmbalagem: 1 })).toContain('Informe o preço de compra.');
    expect(novoInsumo({ ...dados, fc: 1.1 }, [])).toMatchObject({ precoDefinido: true, fc: 1.1 });
    expect(novoInsumo(dados, [])).not.toHaveProperty('semPreco');
    expect(tabelaDePrecosDosInsumos([novo])).toEqual({});
  });
  it('digitar o preço: deixa de ser "Sem preço" ou "Preço de Base", fica da dona e passa a valer nas receitas', () => {
    const digitado = atualizarInsumo(semPreco, dadosComPrecoDeCompra(semPreco, 6));
    expect(digitado).toMatchObject({ precoPorEmbalagem: 6, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(digitado).not.toHaveProperty('semPreco');
    const trocado = atualizarInsumo(deBase, dadosComPrecoDeCompra(deBase, 7.5));
    expect(trocado).toMatchObject({ precoPorEmbalagem: 7.5, precoDefinido: true });
    expect(trocado).not.toHaveProperty('precoDeBase');
    expect(situacaoDoPreco(trocado)).toBe('ajustado');
  });
  it('salvar outra coisa (o mínimo do estoque) não muda de quem é o preço; confirmar o preço de base o torna da dona', () => {
    expect(atualizarInsumo(semPreco, { ...semPreco, estoqueMinimo: 2 })).toMatchObject({ semPreco: true, precoDefinido: false, estoqueMinimo: 2 });
    const comMinimo = atualizarInsumo(deBase, { ...deBase, estoqueMinimo: 2 });
    expect(comMinimo).toMatchObject({ precoDeBase: deBase.precoDeBase, precoDefinido: false, precoPorEmbalagem: 6.98 });
    expect(tabelaDePrecosDosInsumos([comMinimo])).toEqual({});
    const confirmado = atualizarInsumo(deBase, { ...deBase, precoDefinido: true });
    expect(confirmado).toMatchObject({ precoPorEmbalagem: 6.98, precoDefinido: true });
    expect(confirmado).not.toHaveProperty('precoDeBase');
  });
  it('só a Unidade e o Preço de compra mudam pela ficha: código, FC e tipo de embalagem vêm da planilha e ficam', () => {
    const comTipo: Insumo = { ...deBase, tipoDeEmbalagem: 'Pacote' };
    expect(atualizarInsumo(comTipo, { ...comTipo, codigo: 'OUTRO', fc: 9, tipoDeEmbalagem: 'Caixa' })).toMatchObject({ codigo: 'MPMS001', fc: 1.02, tipoDeEmbalagem: 'Pacote' });
    expect(atualizarInsumo(farinha, { ...farinha, fc: 3, codigo: 'X' })).not.toHaveProperty('fc');
    expect(atualizarInsumo(farinha, { ...farinha, fc: 3, codigo: 'X' })).not.toHaveProperty('codigo');
  });
  it('trocar a unidade dentro da mesma medida: o preço acompanha (R$ 6,98 por kg = R$ 0,00698 por g) e continua de quem era', () => {
    const emGramas = atualizarInsumo(deBase, dadosComUnidade(deBase, 'g'));
    expect(emGramas).toMatchObject({ unidade: 'g', quantidadeNaEmbalagem: 1, precoDeBase: deBase.precoDeBase, precoDefinido: false });
    expect(emGramas.precoPorEmbalagem).toBeCloseTo(0.00698, 12);
    expect(precoBase(emGramas)).toBeCloseTo(6.98, 9);
    // o insumo das receitas não passa a valer nas contas só por trocar kg por g
    const daPlanilha: Insumo = { ...farinha, unidade: 'kg', precoPorEmbalagem: 4.9, quantidadeNaEmbalagem: 1, precoDefinido: false, estoqueMinimo: 2 };
    expect(atualizarInsumo(daPlanilha, dadosComUnidade(daPlanilha, 'g'))).toMatchObject({ unidade: 'g', precoDefinido: false, estoqueMinimo: 2000 });
    expect(atualizarInsumo(semPreco, dadosComUnidade(semPreco, 'g'))).toMatchObject({ unidade: 'g', semPreco: true, precoDefinido: false });
  });
  it('trocar para outra medida (kg por und): o preço de base não vale mais e o item fica "Sem preço"; "Sem preço" continua assim', () => {
    const porUnidade = atualizarInsumo(deBase, dadosComUnidade(deBase, 'und'));
    expect(porUnidade).toMatchObject({ unidade: 'und', semPreco: true, precoPorEmbalagem: 0, precoDefinido: false });
    expect(porUnidade).not.toHaveProperty('precoDeBase');
    expect(atualizarInsumo(semPreco, dadosComUnidade(semPreco, 'L'))).toMatchObject({ unidade: 'L', semPreco: true, precoDefinido: false });
  });
  it('o preço editado na tela da receita (tabela antiga) também tira o item de "Sem preço"', () => {
    const [i] = aplicarPrecosAntigos([semPreco], { penne: 6 });
    expect(i).toMatchObject({ precoPorEmbalagem: 6, precoDefinido: true });
    expect(i).not.toHaveProperty('semPreco');
  });
});

describe('categorias com a contagem', () => {
  it('não separa por maiúscula ou acento; "Itens das Receitas" e os sem categoria ficam no fim; cada uma com as subcategorias', () => {
    const grupos = gruposDeInsumos([
      { categoria: 'SECOS' },
      { categoria: 'Secos ' },
      { categoria: '' },
      { categoria: CATEGORIA_DAS_RECEITAS },
      { categoria: 'BOVINO', subcategoria: 'PROTEÍNAS BOVINAS' },
      { categoria: 'BOVINO' },
      { categoria: 'AVES' },
    ]);
    expect(grupos.map((g) => [g.nome, g.quantidade])).toEqual([['AVES', 1], ['BOVINO', 2], ['SECOS', 2], [CATEGORIA_DAS_RECEITAS, 1], ['', 1]]);
    expect(grupos[1].subcategorias).toEqual([{ chave: 'proteinas bovinas', nome: 'PROTEÍNAS BOVINAS', quantidade: 1 }]);
  });
  it('os insumos das receitas nascem no grupo "Itens das Receitas"', () => {
    expect(new Set(insumosDasReceitas(RECEITAS).map((i) => i.categoria))).toEqual(new Set([CATEGORIA_DAS_RECEITAS]));
  });
});
