// Fichas técnicas e preparos (26/11/2026): custo das linhas, do preparo, por convidado, ciclos, filtro e validação.
import { describe, it, expect } from 'vitest';
import {
  CATEGORIAS_DE_PREPARO, agruparFichas, calcularFicha, categoriasDaFicha, custoPorUnidadeDoPreparo, filtrarFichas,
  custoPorUnidadeDeExibicao, porcaoDeExibicao, quantidadeDeExibicao, usosDoItem, usosDoPreparo, validarFicha,
  type CadastroDasFichas, type ComponenteDaFicha, type DadosDoComponente, type FichaTecnica,
} from '@/itens/dominio/fichas';
import type { ItemComprado } from '@/itens/dominio/itens';
import { CATEGORIAS_RECEITA } from '@/lib/produtos';

const item = (p: Partial<ItemComprado>): ItemComprado => ({
  id: 'x', empresa_id: 'buffet', tipo: 'alimento', codigo: null, nome: 'Item', categoria: 'Secos', subcategoria: null,
  unidade: 'kg', fc: 1, tipo_embalagem: null, preco_embalagem: null, quantidade_embalagem: 1,
  preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null, observacoes: null, ativo: true,
  versao: 1, origem_id: null, origem_versao: null, criado_em: '2026-11-26T00:00:00Z', atualizado_em: '2026-11-26T00:00:00Z',
  ...p,
});

const ficha = (p: Partial<FichaTecnica>): FichaTecnica => ({
  id: 'f', empresa_id: 'buffet', tipo: 'prato', nome: 'Ficha', categoria: 'Risotos', descricao: null,
  rendimento_quantidade: 1, rendimento_unidade: 'kg', porcao_quantidade: null, fator_correcao: 1, passos: [],
  observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-26T00:00:00Z', atualizado_em: '2026-11-26T00:00:00Z',
  ...p,
});

let seq = 0;
const linha = (ficha_id: string, p: Partial<ComponenteDaFicha>): ComponenteDaFicha => ({
  id: `c${++seq}`, ficha_id, ordem: seq, item_id: null, preparo_id: null, quantidade: 1, unidade: 'kg', ...p,
});

function cadastro(itens: ItemComprado[], fichas: FichaTecnica[], componentes: ComponenteDaFicha[]): CadastroDasFichas {
  const porFicha = new Map<string, ComponenteDaFicha[]>();
  for (const c of componentes) porFicha.set(c.ficha_id, [...(porFicha.get(c.ficha_id) ?? []), c]);
  return {
    itens: new Map(itens.map((i) => [i.id, i])),
    fichas: new Map(fichas.map((f) => [f.id, f])),
    componentes: porFicha,
  };
}

const arroz = item({ id: 'arroz', nome: 'Arroz arbóreo', unidade: 'kg', preco_embalagem: 28.9, quantidade_embalagem: 1, fc: 1 });
const creme = item({ id: 'creme', nome: 'Creme de leite', unidade: 'L', preco_embalagem: 32, quantidade_embalagem: 1 });
const limao = item({ id: 'limao', nome: 'Limão siciliano', unidade: 'kg', preco_embalagem: 14.5, quantidade_embalagem: 1, fc: 1.35 });
const manteiga = item({ id: 'manteiga', nome: 'Manteiga', unidade: 'kg', preco_embalagem: null });
const risoto = ficha({ id: 'risoto', nome: 'Risoto de limão', rendimento_quantidade: 5, rendimento_unidade: 'kg', porcao_quantidade: 0.18 });

const linhasDoRisoto = (arrozEm: Partial<ComponenteDaFicha> = { quantidade: 1.2, unidade: 'kg' }) => [
  linha('risoto', { item_id: 'arroz', ...arrozEm }),
  linha('risoto', { item_id: 'creme', quantidade: 0.4, unidade: 'L' }),
  linha('risoto', { item_id: 'limao', quantidade: 0.3, unidade: 'kg' }),
];

describe('o custo da ficha', () => {
  it('risoto: custo das linhas (com FC), total, por kg, por convidado e quantos serve', () => {
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao], [risoto], linhasDoRisoto()));
    expect(r.linhas.map((l) => l.nome)).toEqual(['Arroz arbóreo', 'Creme de leite', 'Limão siciliano']);
    expect(r.linhas[0].custo).toBeCloseTo(34.68, 2);
    expect(r.linhas[1].custo).toBeCloseTo(12.8, 2);
    expect(r.linhas[2].custo).toBeCloseTo(5.87, 2);
    expect(r.linhas.every((l) => l.erro === null && !l.ehPreparo)).toBe(true);
    expect(r.total).toBeCloseTo(53.35, 2);
    expect(r.semPreco).toBe(0);
    expect(r.custoPorUnidade).toBeCloseTo(10.67, 2);
    expect(r.custoPorConvidado).toBeCloseTo(1.92, 2);
    expect(r.serve).toBe(27);
  });

  it('o arroz em gramas (1200 g) dá o mesmo custo', () => {
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao], [risoto], linhasDoRisoto({ quantidade: 1200, unidade: 'g' })));
    expect(r.linhas[0].custo).toBeCloseTo(34.68, 2);
    expect(r.total).toBeCloseTo(53.35, 2);
  });

  it('item sem preço: a linha fica sem custo e sem erro, conta em semPreco e o total sai sem ela', () => {
    const linhas = [...linhasDoRisoto(), linha('risoto', { item_id: 'manteiga', quantidade: 0.1, unidade: 'kg' })];
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao, manteiga], [risoto], linhas));
    expect(r.semPreco).toBe(1);
    expect(r.linhas[3]).toMatchObject({ nome: 'Manteiga', custo: null, erro: null });
    expect(r.total).toBeCloseTo(53.35, 2);
  });

  it('unidade de outra grandeza (0,5 L de um item em kg) é erro da linha e conta em semPreco', () => {
    const linhas = [...linhasDoRisoto(), linha('risoto', { item_id: 'limao', quantidade: 0.5, unidade: 'L' })];
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao], [risoto], linhas));
    expect(r.linhas[3].custo).toBeNull();
    expect(r.linhas[3].erro).toBe('Limão siciliano: a unidade L não combina com a do cadastro (kg).'); // TEXTO NOVO
    expect(r.semPreco).toBe(1);
    expect(r.total).toBeCloseTo(53.35, 2);
    expect(Number.isFinite(r.custoPorUnidade)).toBe(true);
  });

  it('alimento sem FC (null): nunca se presume 1 — a linha fica sem custo, com o erro, e conta em semPreco', () => {
    const semFc = { ...arroz, fc: null };
    const r = calcularFicha('risoto', cadastro([semFc, creme, limao], [risoto], linhasDoRisoto()));
    expect(r.linhas[0]).toMatchObject({ nome: 'Arroz arbóreo', custo: null, erro: 'Arroz arbóreo: sem fator de correção.' }); // TEXTO NOVO
    expect(r.semPreco).toBe(1);
    expect(r.total).toBeCloseTo(12.8 + 5.87, 1);
  });

  it('bebida com FC zero também fica sem custo e com o erro', () => {
    const suco = item({ id: 'suco', tipo: 'bebida', nome: 'Suco de uva', unidade: 'L', preco_embalagem: 10, quantidade_embalagem: 1, fc: 0 });
    const r = calcularFicha('risoto', cadastro([suco], [risoto], [linha('risoto', { item_id: 'suco', quantidade: 1, unidade: 'L' })]));
    expect(r.linhas[0]).toMatchObject({ custo: null, erro: 'Suco de uva: sem fator de correção.' });
    expect(r.semPreco).toBe(1);
    expect(r.total).toBeNull();
  });

  it('suprimento (não tem FC) entra com fator 1', () => {
    const guardanapo = item({ id: 'guardanapo', tipo: 'suprimento', nome: 'Guardanapo', unidade: 'und', preco_embalagem: 5, quantidade_embalagem: 100, fc: null });
    const r = calcularFicha('risoto', cadastro([guardanapo], [risoto], [linha('risoto', { item_id: 'guardanapo', quantidade: 20, unidade: 'und' })]));
    expect(r.linhas[0].erro).toBeNull();
    expect(r.linhas[0].custo).toBeCloseTo(1, 6);
    expect(r.semPreco).toBe(0);
  });

  it('item que não está no cadastro é erro da linha, sem NaN', () => {
    const r = calcularFicha('risoto', cadastro([], [risoto], [linha('risoto', { item_id: 'sumiu', quantidade: 1, unidade: 'kg' })]));
    expect(r.linhas[0].erro).toBe('Item não encontrado no cadastro.'); // TEXTO NOVO
    expect(r.linhas[0].custo).toBeNull();
    expect(r.total).toBeNull();
    expect(r.semPreco).toBe(1);
    expect(r.custoPorUnidade).toBeNull();
    expect(r.custoPorConvidado).toBeNull();
  });

  it('prato sem porção: sem custo por convidado e sem "serve"', () => {
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao], [{ ...risoto, porcao_quantidade: null }], linhasDoRisoto()));
    expect(r.custoPorUnidade).toBeCloseTo(10.67, 2);
    expect(r.custoPorConvidado).toBeNull();
    expect(r.serve).toBeNull();
  });

  it('o fator de correção do prato (1,1) multiplica o custo por convidado', () => {
    const r = calcularFicha('risoto', cadastro([arroz, creme, limao], [{ ...risoto, fator_correcao: 1.1 }], linhasDoRisoto()));
    expect(r.custoPorConvidado).toBeCloseTo(53.3525 / 5 * 0.18 * 1.1, 6);
    expect(r.custoPorConvidado).toBeCloseTo(2.11, 2);
    expect(r.serve).toBe(27);
  });

  it('ficha que não existe volta vazia, sem exceção', () => {
    const r = calcularFicha('nada', cadastro([], [], []));
    expect(r).toEqual({ linhas: [], total: null, semPreco: 0, custoPorUnidade: null, custoPorConvidado: null, serve: null });
  });
});

describe('os preparos', () => {
  const agua = item({ id: 'agua', nome: 'Água mineral', unidade: 'L', preco_embalagem: 4.6, quantidade_embalagem: 1 });
  const caldo = ficha({ id: 'caldo', tipo: 'preparo', nome: 'Caldo', categoria: 'Caldos e fundos', rendimento_quantidade: 4, rendimento_unidade: 'L' });
  const prato = ficha({ id: 'prato', nome: 'Risoto com caldo', rendimento_quantidade: 3, rendimento_unidade: 'kg' });

  it('caldo que rende 4 L e custa R$ 18,40, usado com 2 L, custa R$ 9,20 na linha', () => {
    const c = cadastro([agua], [caldo, prato], [
      linha('caldo', { item_id: 'agua', quantidade: 4, unidade: 'L' }),
      linha('prato', { preparo_id: 'caldo', quantidade: 2, unidade: 'L' }),
    ]);
    expect(calcularFicha('caldo', c).total).toBeCloseTo(18.4, 2);
    expect(custoPorUnidadeDoPreparo('caldo', c)).toBeCloseTo(4.6, 2);
    const r = calcularFicha('prato', c);
    expect(r.linhas[0]).toMatchObject({ nome: 'Caldo', ehPreparo: true, erro: null });
    expect(r.linhas[0].custo).toBeCloseTo(9.2, 2);
  });

  it('o preparo em ml numa ficha converte para o rendimento em L', () => {
    const c = cadastro([agua], [caldo, prato], [
      linha('caldo', { item_id: 'agua', quantidade: 4, unidade: 'L' }),
      linha('prato', { preparo_id: 'caldo', quantidade: 500, unidade: 'ml' }),
    ]);
    expect(calcularFicha('prato', c).linhas[0].custo).toBeCloseTo(2.3, 2);
  });

  it('ciclo (A usa B, B usa A): as duas linhas com o erro de ciclo, sem exceção', () => {
    const a = ficha({ id: 'A', tipo: 'preparo', nome: 'Preparo A', rendimento_unidade: 'kg' });
    const b = ficha({ id: 'B', tipo: 'preparo', nome: 'Preparo B', rendimento_unidade: 'kg' });
    const c = cadastro([], [a, b], [linha('A', { preparo_id: 'B' }), linha('B', { preparo_id: 'A' })]);
    const ra = calcularFicha('A', c);
    const rb = calcularFicha('B', c);
    expect(ra.linhas[0]).toMatchObject({ custo: null, erro: 'Preparo B: este preparo usa ele mesmo.' }); // TEXTO NOVO
    expect(rb.linhas[0]).toMatchObject({ custo: null, erro: 'Preparo A: este preparo usa ele mesmo.' }); // TEXTO NOVO
    expect(custoPorUnidadeDoPreparo('A', c)).toBeNull();
  });

  it('preparo que usa ele mesmo direto: erro na linha', () => {
    const a = ficha({ id: 'A', tipo: 'preparo', nome: 'Preparo A' });
    const r = calcularFicha('A', cadastro([], [a], [linha('A', { preparo_id: 'A' })]));
    expect(r.linhas[0].erro).toBe('Preparo A: este preparo usa ele mesmo.'); // TEXTO NOVO
  });

  it('preparo com uma linha sem preço não tem custo, e a linha do prato que o usa fica sem preço', () => {
    const manteigaL = item({ id: 'manteiga', nome: 'Manteiga', unidade: 'kg', preco_embalagem: null });
    const c = cadastro([agua, manteigaL], [caldo, prato], [
      linha('caldo', { item_id: 'agua', quantidade: 4, unidade: 'L' }),
      linha('caldo', { item_id: 'manteiga', quantidade: 0.1, unidade: 'kg' }),
      linha('prato', { preparo_id: 'caldo', quantidade: 2, unidade: 'L' }),
    ]);
    expect(custoPorUnidadeDoPreparo('caldo', c)).toBeNull();
    const r = calcularFicha('prato', c);
    expect(r.linhas[0]).toMatchObject({ custo: null, erro: null, ehPreparo: true });
    expect(r.semPreco).toBe(1);
    expect(r.total).toBeNull();
  });

  it('preparo em unidade de outra grandeza que o rendimento é erro da linha', () => {
    const c = cadastro([agua], [caldo, prato], [
      linha('caldo', { item_id: 'agua', quantidade: 4, unidade: 'L' }),
      linha('prato', { preparo_id: 'caldo', quantidade: 2, unidade: 'kg' }),
    ]);
    expect(calcularFicha('prato', c).linhas[0].erro).toBe('Caldo: a unidade kg não combina com a do cadastro (L).'); // TEXTO NOVO
  });
});

describe('os usos', () => {
  const componentes = [
    linha('f1', { item_id: 'arroz' }), linha('f1', { item_id: 'arroz' }), linha('f2', { item_id: 'arroz' }),
    linha('f2', { preparo_id: 'caldo' }), linha('f3', { item_id: 'limao' }),
  ];
  it('usosDoItem conta fichas distintas (duas linhas na mesma ficha contam 1)', () => {
    expect(usosDoItem('arroz', componentes)).toBe(2);
    expect(usosDoItem('limao', componentes)).toBe(1);
    expect(usosDoItem('nada', componentes)).toBe(0);
  });
  it('usosDoPreparo conta as fichas que usam o preparo', () => {
    expect(usosDoPreparo('caldo', componentes)).toBe(1);
    expect(usosDoPreparo('arroz', componentes)).toBe(0);
  });
});

describe('categorias, filtro e grupos', () => {
  it('prato usa as categorias de receita; preparo, as de preparo', () => {
    expect(categoriasDaFicha('prato')).toEqual(CATEGORIAS_RECEITA);
    expect(categoriasDaFicha('preparo')).toEqual(CATEGORIAS_DE_PREPARO);
    expect(CATEGORIAS_DE_PREPARO).toEqual(['Molhos', 'Massas e bases', 'Caldos e fundos', 'Recheios', 'Coberturas', 'Outros']);
  });

  const fichas = [
    ficha({ id: '1', nome: 'Risoto de limão', categoria: 'Risotos', estimada: true }),
    ficha({ id: '2', nome: 'Salmão grelhado', categoria: 'Peixes e frutos do mar' }),
    ficha({ id: '3', nome: 'Arroz branco', categoria: 'Guarnições' }),
  ];
  const semPreco = new Set(['3']);
  const calculo = (id: string) => ({
    linhas: [], total: 10, semPreco: semPreco.has(id) ? 1 : 0, custoPorUnidade: null, custoPorConvidado: null, serve: null,
  });
  const vazio = { busca: '', categorias: [], situacao: [] };

  it('busca sem acento, filtra por categoria e por situação; listas vazias não filtram', () => {
    expect(filtrarFichas(fichas, { ...vazio, busca: 'salmao' }, calculo).map((f) => f.id)).toEqual(['2']);
    expect(filtrarFichas(fichas, { ...vazio, categorias: ['Risotos'] }, calculo).map((f) => f.id)).toEqual(['1']);
    expect(filtrarFichas(fichas, { ...vazio, situacao: ['estimada'] }, calculo).map((f) => f.id)).toEqual(['1']);
    expect(filtrarFichas(fichas, { ...vazio, situacao: ['conferida'] }, calculo).map((f) => f.id)).toEqual(['2', '3']);
    expect(filtrarFichas(fichas, { ...vazio, situacao: ['sem-preco'] }, calculo).map((f) => f.id)).toEqual(['3']);
    expect(filtrarFichas(fichas, { ...vazio, situacao: ['estimada', 'sem-preco'] }, calculo).map((f) => f.id)).toEqual(['1', '3']);
    expect(filtrarFichas(fichas, vazio, calculo)).toHaveLength(3);
  });

  it('agrupa por categoria em ordem alfabética, fichas por nome; categoria vazia vira "Sem categoria"', () => {
    const g = agruparFichas([
      ficha({ id: 'a', nome: 'Zucchini', categoria: 'Guarnições' }),
      ficha({ id: 'b', nome: 'Arroz', categoria: 'Guarnições' }),
      ficha({ id: 'c', nome: 'Aioli', categoria: 'Molhos' }),
      ficha({ id: 'd', nome: 'Sem nada', categoria: ' ' }),
    ]);
    expect(g.map((x) => x.categoria)).toEqual(['Guarnições', 'Molhos', 'Sem categoria']);
    expect(g[0].fichas.map((f) => f.id)).toEqual(['b', 'a']);
  });
});

describe('a validação', () => {
  const vazio = cadastro([arroz], [], []);
  const umaLinha: DadosDoComponente[] = [{ item_id: 'arroz', preparo_id: null, quantidade: 1, unidade: 'kg' }];
  const base = { nome: 'Risoto', tipo: 'prato' as const, rendimento_quantidade: 5, rendimento_unidade: 'kg' as const, porcao_quantidade: 0.18, fator_correcao: 1 };

  it('ficha correta passa', () => {
    expect(validarFicha(base, umaLinha, vazio)).toEqual([]);
  });

  it('recusa sem nome, sem componente, rendimento 0, porção 0 e quantidade 0', () => {
    expect(validarFicha({ ...base, nome: '  ' }, umaLinha, vazio)).toContain('Informe o nome.'); // TEXTO NOVO
    expect(validarFicha(base, [], vazio)).toContain('Inclua pelo menos um item ou preparo.'); // TEXTO NOVO
    expect(validarFicha({ ...base, rendimento_quantidade: 0 }, umaLinha, vazio)).toContain('O rendimento precisa ser maior que zero.'); // TEXTO NOVO
    expect(validarFicha({ ...base, porcao_quantidade: 0 }, umaLinha, vazio)).toContain('A porção precisa ser maior que zero.'); // TEXTO NOVO
    expect(validarFicha(base, [{ ...umaLinha[0], quantidade: 0 }], vazio)).toContain('Cada linha precisa de uma quantidade maior que zero.'); // TEXTO NOVO
  });

  it('um preparo não pode entrar nele mesmo, direto ou por outro preparo', () => {
    const b = ficha({ id: 'B', tipo: 'preparo', nome: 'B' });
    const c = cadastro([], [b], [linha('B', { preparo_id: 'A' })]);
    const dados = { ...base, id: 'A', tipo: 'preparo' as const, porcao_quantidade: null };
    expect(validarFicha(dados, [{ item_id: null, preparo_id: 'A', quantidade: 1, unidade: 'kg' }], c)).toContain('Um preparo não pode entrar nele mesmo.'); // TEXTO NOVO
    expect(validarFicha(dados, [{ item_id: null, preparo_id: 'B', quantidade: 1, unidade: 'kg' }], c)).toContain('Um preparo não pode entrar nele mesmo.'); // TEXTO NOVO
  });
});

describe('o que vai para a tela', () => {
  const conta = (custoPorUnidade: number | null) => ({
    linhas: [], total: custoPorUnidade, semPreco: 0, custoPorUnidade, custoPorConvidado: null, serve: null,
  });

  it('custo por unidade: g e kg viram por kg, ml e L por L, und fica por und', () => {
    // Preparo de 4000 g que custa R$ 18,40 → R$ 0,0046 por g → R$ 4,60 por kg.
    const g = custoPorUnidadeDeExibicao(conta(18.4 / 4000), { rendimento_unidade: 'g' });
    expect(g?.unidade).toBe('kg');
    expect(g?.valor).toBeCloseTo(4.6, 6);
    expect(custoPorUnidadeDeExibicao(conta(4.6), { rendimento_unidade: 'kg' })).toEqual({ valor: 4.6, unidade: 'kg' });
    const ml = custoPorUnidadeDeExibicao(conta(0.0046), { rendimento_unidade: 'ml' });
    expect(ml?.unidade).toBe('L');
    expect(ml?.valor).toBeCloseTo(4.6, 6);
    expect(custoPorUnidadeDeExibicao(conta(4.6), { rendimento_unidade: 'L' })).toEqual({ valor: 4.6, unidade: 'L' });
    expect(custoPorUnidadeDeExibicao(conta(1.5), { rendimento_unidade: 'und' })).toEqual({ valor: 1.5, unidade: 'und' });
    expect(custoPorUnidadeDeExibicao(conta(null), { rendimento_unidade: 'g' })).toBeNull();
  });

  it('quantidade: 1000 g ou mais vira kg, 1000 ml ou mais vira L; o resto fica como está', () => {
    expect(quantidadeDeExibicao(5000, 'g')).toEqual({ quantidade: 5, unidade: 'kg' });
    expect(quantidadeDeExibicao(1000, 'g')).toEqual({ quantidade: 1, unidade: 'kg' });
    expect(quantidadeDeExibicao(180, 'g')).toEqual({ quantidade: 180, unidade: 'g' });
    expect(quantidadeDeExibicao(0.5, 'kg')).toEqual({ quantidade: 0.5, unidade: 'kg' });
    expect(quantidadeDeExibicao(1500, 'ml')).toEqual({ quantidade: 1.5, unidade: 'L' });
    expect(quantidadeDeExibicao(250, 'ml')).toEqual({ quantidade: 250, unidade: 'ml' });
    expect(quantidadeDeExibicao(30, 'und')).toEqual({ quantidade: 30, unidade: 'und' });
  });

  it('porção: menos de 1 kg vira g e menos de 1 L vira ml; 1000 g ou ml sobem; o resto fica como está', () => {
    const g = porcaoDeExibicao(0.05, 'kg');
    expect(g.unidade).toBe('g');
    expect(g.quantidade).toBeCloseTo(50, 9);
    expect(porcaoDeExibicao(0.18, 'kg').unidade).toBe('g');
    expect(porcaoDeExibicao(0.18, 'kg').quantidade).toBeCloseTo(180, 9);
    const ml = porcaoDeExibicao(0.25, 'L');
    expect(ml.unidade).toBe('ml');
    expect(ml.quantidade).toBeCloseTo(250, 9);
    expect(porcaoDeExibicao(1.5, 'kg')).toEqual({ quantidade: 1.5, unidade: 'kg' });
    expect(porcaoDeExibicao(1, 'L')).toEqual({ quantidade: 1, unidade: 'L' });
    expect(porcaoDeExibicao(180, 'g')).toEqual({ quantidade: 180, unidade: 'g' });
    expect(porcaoDeExibicao(1200, 'g')).toEqual({ quantidade: 1.2, unidade: 'kg' });
    expect(porcaoDeExibicao(1500, 'ml')).toEqual({ quantidade: 1.5, unidade: 'L' });
    expect(porcaoDeExibicao(0.5, 'und')).toEqual({ quantidade: 0.5, unidade: 'und' });
  });
});
