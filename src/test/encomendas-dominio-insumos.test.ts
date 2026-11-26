import { describe, expect, it } from 'vitest';
import { RECEITAS } from '@/test/fixtures-encomendas/semente';
import { calcularReceita, normalizarNome } from '@/encomendas/dominio/custos';
import {
  CATEGORIA_DAS_RECEITAS,
  alertaDoInsumo,
  aplicarPrecosAntigos,
  atualizarInsumo,
  comAvisoAtual,
  categoriasDosInsumos,
  converter,
  criarId,
  custoProporcional,
  ErroDeUnidade,
  faltaParaOMinimo,
  grandezaDe,
  insumoPeloNome,
  insumosDasReceitas,
  lerUnidade,
  mesmaGrandeza,
  novoInsumo,
  precoBase,
  situacaoDoEstoque,
  tabelaDePrecosDosInsumos,
  validarInsumo,
  type DadosDoInsumo,
  type Insumo,
} from '@/encomendas/dominio/insumos';

const farinha: Insumo = { id: 'farinha', nome: 'Farinha de trigo', categoria: 'Secos', unidade: 'g', precoPorEmbalagem: 20, quantidadeNaEmbalagem: 1000, alertaQuando: 'atingir', precoDefinido: true, saldo: 0 };
const dados: DadosDoInsumo = { nome: 'Açúcar', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 25, quantidadeNaEmbalagem: 5, alertaQuando: 'atingir' };

describe('unidades e conversões', () => {
  it('converte dentro da mesma grandeza', () => {
    expect(converter(1500, 'g', 'kg')).toBe(1.5);
    expect(converter(2, 'kg', 'g')).toBe(2000);
    expect(converter(250, 'ml', 'L')).toBe(0.25);
    expect(converter(1.5, 'L', 'ml')).toBe(1500);
    expect(converter(3, 'und', 'und')).toBe(3);
    expect(converter(7, 'g', 'g')).toBe(7);
  });
  it('entre grandezas diferentes é erro explícito, nunca um palpite', () => {
    for (const [de, para] of [['g', 'ml'], ['kg', 'L'], ['und', 'g'], ['ml', 'und'], ['L', 'kg']]) {
      expect(() => converter(1, de, para), `${de} → ${para}`).toThrow(ErroDeUnidade);
      expect(mesmaGrandeza(de, para)).toBe(false);
    }
    expect(() => converter(1, 'g', 'ml')).toThrow('Não é possível converter g em ml: são medidas diferentes.');
    expect(() => converter(1, 'xícara', 'g')).toThrow('Unidade desconhecida');
    expect(mesmaGrandeza('xícara', 'g')).toBe(false);
  });
  it('reconhece a grandeza e as escritas comuns da unidade', () => {
    expect([grandezaDe('g'), grandezaDe('kg'), grandezaDe('ml'), grandezaDe('L'), grandezaDe('und')]).toEqual(['massa', 'massa', 'volume', 'volume', 'unidade']);
    expect(['KG', ' Kg ', 'G', 'ML', 'l', 'Litros', 'UN', 'Unid.', 'unidade'].map(lerUnidade)).toEqual(['kg', 'kg', 'g', 'ml', 'L', 'L', 'und', 'und', 'und']);
    expect(lerUnidade('caixa')).toBeNull();
    expect(lerUnidade(12)).toBeNull();
  });
});

describe('custo do insumo', () => {
  it('custo proporcional: R$ 20 por 1000 g → 100 g custam R$ 2,00', () => {
    expect(custoProporcional(farinha, 100, 'g')).toBeCloseTo(2, 10);
    expect(custoProporcional(farinha, 0.1, 'kg')).toBeCloseTo(2, 10); // a quantidade pode vir em outra unidade da mesma grandeza
    expect(custoProporcional(farinha, 100)).toBeCloseTo(2, 10);
    expect(() => custoProporcional(farinha, 100, 'ml')).toThrow(ErroDeUnidade);
  });
  it('preço por kg, por L e por unidade (como as receitas da planilha guardam)', () => {
    expect(precoBase(farinha)).toBeCloseTo(20, 10);
    expect(precoBase({ unidade: 'kg', precoPorEmbalagem: 25, quantidadeNaEmbalagem: 5 })).toBe(5);
    expect(precoBase({ unidade: 'ml', precoPorEmbalagem: 9, quantidadeNaEmbalagem: 900 })).toBeCloseTo(10, 10);
    expect(precoBase({ unidade: 'und', precoPorEmbalagem: 18, quantidadeNaEmbalagem: 12 })).toBe(1.5);
  });
});

describe('validação do insumo', () => {
  it('aceita o cadastro completo', () => {
    expect(validarInsumo(dados, [farinha])).toEqual([]);
    expect(validarInsumo({ ...dados, precoPorEmbalagem: 0 })).toEqual([]); // preço zero pode
  });
  it('exige nome e unidade; a categoria só organiza a lista e pode faltar', () => {
    expect(validarInsumo({ ...dados, nome: '  ' })).toContain('Informe o nome.');
    expect(validarInsumo({ ...dados, categoria: '' })).toEqual([]);
    expect(validarInsumo({ ...dados, unidade: 'caixa' as never })).toContain('Informe a unidade (g, kg, ml, L ou und).');
  });
  it('recusa preço negativo, quantidade na embalagem que não é positiva e qualquer número negativo', () => {
    expect(validarInsumo({ ...dados, precoPorEmbalagem: -1 })).toContain('O preço de compra não pode ser negativo.');
    expect(validarInsumo({ ...dados, quantidadeNaEmbalagem: 0 })).toContain('A quantidade na embalagem precisa ser maior que zero.');
    expect(validarInsumo({ ...dados, quantidadeNaEmbalagem: -2 })).toContain('A quantidade na embalagem precisa ser maior que zero.');
    expect(validarInsumo({ ...dados, estoqueMinimo: -1 })).toContain('O estoque mínimo não pode ser negativo.');
    expect(validarInsumo({ ...dados, pesoPorEmbalagemG: -1 })).toContain('O peso por embalagem não pode ser negativo.');
    expect(validarInsumo({ ...dados, precoPorEmbalagem: Number.NaN })).toContain('Informe o preço de compra.');
  });
  it('recusa nome repetido (sem ligar para acento, maiúscula e espaço), mas não o do próprio insumo', () => {
    expect(validarInsumo({ ...dados, nome: ' FARINHA  de Trigo ' }, [farinha])).toContain('Já existe um insumo com esse nome.');
    expect(validarInsumo({ ...dados, id: 'farinha', nome: 'Farinha de Trigo' }, [farinha])).toEqual([]);
    // o nome antigo de um insumo renomeado continua sendo dele
    expect(validarInsumo({ ...dados, nome: 'Trigo' }, [{ ...farinha, outrosNomes: ['trigo'] }])).toContain('Já existe um insumo com esse nome.');
  });
});

describe('criar e atualizar', () => {
  it('insumo novo nasce sem saldo, com id pelo nome e preço definido', () => {
    expect(novoInsumo(dados, ['acucar'])).toEqual({ id: 'acucar-2', nome: 'Açúcar', categoria: 'Secos', unidade: 'kg', precoPorEmbalagem: 25, quantidadeNaEmbalagem: 5, alertaQuando: 'atingir', precoDefinido: true, saldo: 0 });
    expect(criarId('Creme de Leite 200 g', [])).toBe('creme-de-leite-200-g');
  });
  it('atualizar nunca mexe no saldo e só define o preço quando ele muda (ou a dona confirma)', () => {
    const daPlanilha: Insumo = { ...farinha, precoDefinido: false, saldo: 300 };
    const soCategoria = atualizarInsumo(daPlanilha, { ...daPlanilha, categoria: 'Farinhas' });
    expect(soCategoria).toMatchObject({ categoria: 'Farinhas', saldo: 300, precoDefinido: false });
    expect(atualizarInsumo(daPlanilha, { ...daPlanilha, precoPorEmbalagem: 22 }).precoDefinido).toBe(true);
    expect(atualizarInsumo(daPlanilha, { ...daPlanilha, precoDefinido: true }).precoDefinido).toBe(true);
    // a mesma coisa escrita em outra unidade não é mudança de preço
    expect(atualizarInsumo(daPlanilha, { ...daPlanilha, unidade: 'kg', quantidadeNaEmbalagem: 1 }).precoDefinido).toBe(false);
    // depois de definido, não volta atrás
    expect(atualizarInsumo(farinha, { ...farinha, precoDefinido: false }).precoDefinido).toBe(true);
  });
  it('mudar a unidade dentro da mesma grandeza converte o saldo; para outra grandeza, só sem movimentações', () => {
    const comSaldo: Insumo = { ...farinha, saldo: 2500, ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' };
    expect(atualizarInsumo(comSaldo, { ...comSaldo, unidade: 'kg', quantidadeNaEmbalagem: 1 }).saldo).toBe(2.5);
    expect(() => atualizarInsumo(comSaldo, { ...comSaldo, unidade: 'L' })).toThrow('já tem movimentações');
    expect(atualizarInsumo(farinha, { ...farinha, unidade: 'L' })).toMatchObject({ unidade: 'L', saldo: 0 });
  });
  it('ao renomear, o nome antigo continua apontando para o insumo (as receitas não perdem a ligação)', () => {
    const renomeado = atualizarInsumo(farinha, { ...farinha, nome: 'Farinha de trigo tipo 1' });
    expect(renomeado.outrosNomes).toEqual(['farinha de trigo']);
    expect(insumoPeloNome([renomeado], 'FARINHA DE TRIGO')?.id).toBe('farinha');
    expect(tabelaDePrecosDosInsumos([renomeado])).toEqual({ 'farinha de trigo tipo 1': 20, 'farinha de trigo': 20 });
    // voltar ao nome antigo não o deixa repetido
    expect(atualizarInsumo(renomeado, { ...renomeado, nome: 'Farinha de Trigo' }).outrosNomes).toEqual(['farinha de trigo tipo 1']);
  });
});

describe('situação e alerta do estoque mínimo', () => {
  const com = (saldo: number, extra: Partial<Insumo> = {}) => ({ ...farinha, saldo, ...extra });
  it('modo "atingir": avisa quando o saldo chega ao mínimo', () => {
    expect(situacaoDoEstoque(com(501, { estoqueMinimo: 500 }))).toBe('Normal');
    expect(situacaoDoEstoque(com(500, { estoqueMinimo: 500 }))).toBe('Baixo');
    expect(alertaDoInsumo(com(500, { estoqueMinimo: 500 }))).toBe('minimo');
    expect(alertaDoInsumo(com(501, { estoqueMinimo: 500 }))).toBeNull();
  });
  it('o aviso é sempre "quando restar essa quantidade ou menos": o modo antigo "abaixo" vale igual ao "atingir" e some ao gravar', () => {
    expect(situacaoDoEstoque(com(500, { estoqueMinimo: 500, alertaQuando: 'abaixo' }))).toBe('Baixo');
    expect(alertaDoInsumo(com(500, { estoqueMinimo: 500, alertaQuando: 'abaixo' }))).toBe('minimo');
    expect(situacaoDoEstoque(com(501, { estoqueMinimo: 500, alertaQuando: 'abaixo' }))).toBe('Normal');
    expect(comAvisoAtual(com(10, { estoqueMinimo: 5, alertaQuando: 'abaixo' }))).toMatchObject({ estoqueMinimo: 5, alertaQuando: 'atingir' });
    expect(novoInsumo({ ...dados, estoqueMinimo: 2, alertaQuando: 'abaixo' }, []).alertaQuando).toBe('atingir');
    expect(atualizarInsumo(com(0, { alertaQuando: 'abaixo' }), { ...farinha, estoqueMinimo: 2, alertaQuando: 'abaixo' }).alertaQuando).toBe('atingir');
  });
  it('o aviso é opcional: sem quantidade, nunca fica Baixo', () => {
    expect(situacaoDoEstoque(com(1))).toBe('Normal');
    expect(alertaDoInsumo(com(1))).toBeNull();
  });
  it('saldo zerado avisa quando o insumo tem mínimo ou já foi movimentado; o que nunca foi movimentado não', () => {
    expect(situacaoDoEstoque(com(0))).toBe('Zerado');
    expect(alertaDoInsumo(com(0))).toBeNull();
    expect(alertaDoInsumo(com(0, { ultimaMovimentacaoEm: '2026-10-13T10:00:00.000Z' }))).toBe('zerado');
    expect(alertaDoInsumo(com(0, { estoqueMinimo: 0, alertaQuando: 'abaixo' }))).toBe('zerado');
    expect(situacaoDoEstoque(com(3))).toBe('Normal'); // sem mínimo, qualquer saldo é normal
  });
  it('quanto falta para voltar ao mínimo', () => {
    expect(faltaParaOMinimo(com(200, { estoqueMinimo: 500 }))).toBe(300);
    expect(faltaParaOMinimo(com(500, { estoqueMinimo: 500 }))).toBe(0);
    expect(faltaParaOMinimo(com(0))).toBe(0);
  });
  it('categorias em uso, sem repetir e sem a vazia', () => {
    expect(categoriasDosInsumos([farinha, { categoria: '' }, { categoria: 'Laticínios' }, { categoria: 'Secos ' }])).toEqual(['Laticínios', 'Secos']);
  });
});

describe('insumos das receitas da planilha', () => {
  const insumos = insumosDasReceitas(RECEITAS);
  it('um insumo para cada ingrediente que não é ligação a preparo, sem repetir o nome', () => {
    const nomes = new Set<string>();
    for (const r of RECEITAS) r.blocos.forEach((b) => b.ingredientes.forEach((l, j) => b.ligacoes[j] === null && nomes.add(normalizarNome(l[0]))));
    expect(insumos.map((i) => normalizarNome(i.nome)).sort()).toEqual([...nomes].sort());
    expect(new Set(insumos.map((i) => i.id)).size).toBe(insumos.length);
    // os preparos ligados (ex.: "Creme de limão") não viram insumo
    expect(insumoPeloNome(insumos, 'Creme de limão')).toBeUndefined();
  });
  it('nascem com o preço da planilha em embalagem de 1 kg / 1 L / 1 und, sem saldo e sem preço definido', () => {
    expect(insumoPeloNome(insumos, 'Sal refinado')).toMatchObject({ unidade: 'kg', quantidadeNaEmbalagem: 1, precoPorEmbalagem: 3, precoDefinido: false, saldo: 0, categoria: CATEGORIA_DAS_RECEITAS });
    expect(insumos.every((i) => i.precoDefinido === false && i.saldo === 0 && i.quantidadeNaEmbalagem === 1)).toBe(true);
    expect(new Set(insumos.map((i) => i.unidade))).toEqual(new Set(['kg', 'L', 'und']));
  });
  it('sozinhos não mudam custo nenhum: a tabela de preços das receitas fica vazia', () => {
    expect(tabelaDePrecosDosInsumos(insumos)).toEqual({});
  });
  it('não repete os que já estão no cadastro (nem pelo nome antigo)', () => {
    const renomeado: Insumo = { ...insumoPeloNome(insumos, 'Sal refinado')!, nome: 'Sal da marca nova', outrosNomes: ['sal refinado'] };
    const outros = insumosDasReceitas(RECEITAS, [renomeado]);
    expect(outros).toHaveLength(insumos.length - 1);
    expect(insumoPeloNome(outros, 'Sal refinado')).toBeUndefined();
  });
  it('quando o preço de um insumo é definido, o custo das receitas que o usam muda; as outras linhas ficam', () => {
    const receita = RECEITAS.find((r) => r.id === 'torta-de-limao-e-merengue')!;
    const antes = calcularReceita(receita, tabelaDePrecosDosInsumos(insumos));
    const manteiga = insumoPeloNome(insumos, 'Manteiga sem sal')!;
    const comPreco = insumos.map((i) => (i === manteiga ? atualizarInsumo(i, { ...i, precoPorEmbalagem: 30, quantidadeNaEmbalagem: 0.5 }) : i)); // 500 g por R$ 30 = R$ 60/kg
    const depois = calcularReceita(receita, tabelaDePrecosDosInsumos(comPreco));
    // Base doce: 100 g de manteiga, de R$ 50/kg para R$ 60/kg → + R$ 1,00
    expect(depois[1].total - antes[1].total).toBeCloseTo(1, 6);
    expect(depois[2].total).toBeCloseTo(antes[2].total, 10);
  });
});

describe('preços antigos (editados nas receitas antes dos insumos)', () => {
  it('passam para o insumo de mesmo nome, com preço definido, e o que não tinha insumo vira um', () => {
    const insumos = aplicarPrecosAntigos(insumosDasReceitas(RECEITAS), { 'manteiga sem sal': 60, 'ingrediente novo': 12.5 });
    expect(insumoPeloNome(insumos, 'Manteiga sem sal')).toMatchObject({ precoPorEmbalagem: 60, precoDefinido: true });
    expect(insumoPeloNome(insumos, 'Ingrediente Novo')).toMatchObject({ unidade: 'kg', precoPorEmbalagem: 12.5, quantidadeNaEmbalagem: 1, precoDefinido: true });
    expect(tabelaDePrecosDosInsumos(insumos)).toEqual({ 'manteiga sem sal': 60, 'ingrediente novo': 12.5 });
  });
  it('respeitam a embalagem do insumo: o preço por kg vira o preço da embalagem', () => {
    const [i] = aplicarPrecosAntigos([{ ...farinha, precoDefinido: false }], { 'farinha de trigo': 8 });
    expect(i).toMatchObject({ precoPorEmbalagem: 8, quantidadeNaEmbalagem: 1000, unidade: 'g' }); // 1000 g = 1 kg
    expect(precoBase(i)).toBeCloseTo(8, 10);
  });
});
