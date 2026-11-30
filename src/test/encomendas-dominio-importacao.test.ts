import { describe, expect, it } from 'vitest';
import { CATEGORIAS_DE_FABRICA } from '@/encomendas/dominio/categorias';
import type { Preparo } from '@/encomendas/dominio/estoque';
import {
  chaveDeComparacao,
  codigoDoArquivo,
  colunaPeloCabecalho,
  lerCsv,
  lerDataDaCelula,
  lerNumeroDaCelula,
  linhasQueValem,
  MAXIMO_DE_LINHAS,
  resumoDaPrevia,
  rotuloDasLinhas,
  textoDosRecusados,
  type LinhaBruta,
  type ValorDaCelula,
} from '@/encomendas/dominio/importacao';
import { chaveDaLinhaDoEstoque, movimentacaoDaContagem, previaDoEstoque } from '@/encomendas/dominio/importacao-estoque';
import { insumosComAPrevia, previaDosInsumos } from '@/encomendas/dominio/importacao-insumos';
import { MENSAGEM_PRECO_CALCULADO, MENSAGEM_RECEITA_DO_EXISTENTE, previaDosProdutos, produtosComAPrevia } from '@/encomendas/dominio/importacao-produtos';
import { MENSAGEM_RECEITA_DA_PLANILHA, previaDasReceitas, receitasComAPrevia } from '@/encomendas/dominio/importacao-receitas';
import { aplicarMovimentacao, type Movimentacao } from '@/encomendas/dominio/estoque';
import { MENSAGEM_UNIDADE_COM_MOVIMENTACAO, type Insumo } from '@/encomendas/dominio/insumos';
import type { Produto, Receita } from '@/encomendas/dominio/produtos';

const linhas = (...celulas: Record<string, ValorDaCelula>[]): LinhaBruta[] => celulas.map((c, i) => ({ linha: i + 2, celulas: c }));

const insumo = (x: Partial<Insumo> & Pick<Insumo, 'id' | 'nome'>): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: true,
  saldo: 0,
  ...x,
});

const CASTANHA = insumo({ id: 'castanha', nome: 'Castanha do Pará', codigo: 'MP001', precoPorEmbalagem: 80 });
const FARINHA = insumo({ id: 'farinha', nome: 'Farinha de trigo', precoPorEmbalagem: 5, saldo: 2, ultimaMovimentacaoEm: '2026-10-01T10:00:00Z' });
const OVO = insumo({ id: 'ovo', nome: 'Ovo', unidade: 'und', precoPorEmbalagem: 0.8 });
const CREME: Preparo = { id: 'creme', nome: 'Creme de baunilha', unidade: 'kg', custoUnitario: 20, saldo: 0 };

const RECEITA_DA_PLANILHA: Receita = {
  id: 'torta-antiga',
  titulo: 'Torta antiga',
  categoria: 'Tortas',
  blocos: [{ nome: 'Massa', meta: {}, ingredientes: [['Farinha de trigo', 1, 'kg', 1, 1, 5, 5]], ligacoes: [null], total: 5, resumo: [], passos: [], observacoes: [] }],
};
const RECEITA_NOVA: Receita = {
  id: 'bolo',
  titulo: 'Bolo simples',
  categoria: 'Sobremesas',
  blocos: [],
  componentes: [{ tipo: 'insumo', id: 'farinha', quantidade: 0.5, unidade: 'kg' }],
  rendimento: { quantidade: 1, unidade: 'kg' },
  passos: ['Misture tudo.'],
};

const produto = (x: Partial<Produto> & Pick<Produto, 'id' | 'nome'>): Produto => ({
  categoria: 'Tortas',
  unidade: 'G',
  porPax: 0,
  pesoUnitario: 0,
  pesoReceita: 0,
  custo: 0,
  percentualVenda: 0,
  embalagemId: '',
  ...x,
});

describe('células da planilha', () => {
  it('dinheiro e quantidade escritos de qualquer jeito', () => {
    expect(lerNumeroDaCelula('R$ 1.234,56')).toBe(1234.56);
    expect(lerNumeroDaCelula('1234,56')).toBe(1234.56);
    expect(lerNumeroDaCelula('1234.56')).toBe(1234.56);
    expect(lerNumeroDaCelula('1.234.567')).toBe(1234567);
    expect(lerNumeroDaCelula('1,234.5')).toBe(1234.5);
    expect(lerNumeroDaCelula('  R$7,9  ')).toBe(7.9);
    expect(lerNumeroDaCelula(12.5)).toBe(12.5);
    expect(lerNumeroDaCelula('doze')).toBeNull();
    expect(lerNumeroDaCelula('1,2,3')).toBeNull();
    expect(lerNumeroDaCelula('')).toBeNull();
  });
  it('datas DD/MM/AAAA e AAAA-MM-DD, só as que existem', () => {
    expect(lerDataDaCelula('20/10/2026')).toBe('2026-10-20');
    expect(lerDataDaCelula('2026-10-20')).toBe('2026-10-20');
    expect(lerDataDaCelula('31/02/2026')).toBeNull();
    expect(lerDataDaCelula('ontem')).toBeNull();
  });
  it('a comparação de nomes ignora acentos, maiúsculas, espaços repetidos e a pontuação do fim', () => {
    expect(chaveDeComparacao('  castanha   do PARÁ. ')).toBe(chaveDeComparacao('Castanha do Pará'));
  });
  it('o cabeçalho vale sem o asterisco e sem o "(R$)"; coluna que o modelo não tem é ignorada', () => {
    expect(colunaPeloCabecalho('insumos', 'Preço de compra (R$)*')?.id).toBe('preco');
    expect(colunaPeloCabecalho('insumos', 'preco de compra')?.id).toBe('preco');
    expect(colunaPeloCabecalho('insumos', 'Observação')).toBeUndefined();
  });
  it('as linhas de exemplo e as vazias não contam; acima do limite, a aba inteira é recusada', () => {
    const r = linhasQueValem('insumos', linhas({ descricao: 'Exemplo: Açúcar' }, {}, { descricao: 'Sal', outra: 'x' }));
    expect(r.ignoradas).toBe(2);
    expect(r.linhas).toEqual([{ linha: 4, celulas: { descricao: 'Sal' } }]);
    const muitas = Array.from({ length: MAXIMO_DE_LINHAS + 1 }, (_, i) => ({ linha: i + 2, celulas: { descricao: `Item ${i}` } }));
    expect(linhasQueValem('insumos', muitas).erro).toContain('mais de 5.000 linhas');
  });
  it('CSV com ponto e vírgula ou vírgula e aspas', () => {
    const r = lerCsv('insumos', 'Descrição*;Categoria*;Unidade*;Preço de compra (R$)*\n"Sal; grosso";SECOS;kg;"2,50"\n\nAçúcar;SECOS;kg;4\n');
    expect(r.faltando).toEqual([]);
    expect(r.linhas).toEqual([
      { linha: 2, celulas: { descricao: 'Sal; grosso', categoria: 'SECOS', unidade: 'kg', preco: '2,50' } },
      { linha: 4, celulas: { descricao: 'Açúcar', categoria: 'SECOS', unidade: 'kg', preco: '4' } },
    ]);
    expect(lerCsv('insumos', 'Descrição,Unidade\nSal,kg').faltando).toEqual(['Categoria', 'Preço de compra (R$)']);
  });
  it('o código do arquivo é sempre o mesmo para os mesmos bytes', () => {
    const a = codigoDoArquivo(new TextEncoder().encode('planilha'));
    expect(codigoDoArquivo(new TextEncoder().encode('planilha'))).toBe(a);
    expect(codigoDoArquivo(new TextEncoder().encode('planilhA'))).not.toBe(a);
  });
  it('rótulo das linhas e texto dos recusados', () => {
    expect(rotuloDasLinhas([5])).toBe('linha 5');
    expect(rotuloDasLinhas([7, 5, 6])).toBe('linhas 5 a 7');
    expect(rotuloDasLinhas([5, 9, 7])).toBe('linhas 5, 7 e 9');
    expect(textoDosRecusados({ tipo: 'insumos', criados: 0, atualizados: 0, semMudanca: 0, recusados: [{ linhas: [3], nome: 'Sal', erros: ['Unidade inválida: x.'] }] })).toBe('linha 3 · Sal · Unidade inválida: x.');
  });
});

describe('importar insumos', () => {
  const estado = { insumos: [CASTANHA, FARINHA, OVO], receitas: [RECEITA_DA_PLANILHA, RECEITA_NOVA], produtos: [produto({ id: 'p1', nome: 'Torta', receitaId: 'torta-antiga' })] };

  it('novo, atualizar (só o preenchido), igual e erro', () => {
    const p = previaDosInsumos(
      linhas(
        { descricao: 'Açúcar cristal', categoria: 'SECOS', unidade: 'Kg', preco: 'R$ 4,50', fc: '1,02', estoqueMinimo: 2, codigo: 'MP900' },
        { descricao: 'castanha   do pará.', categoria: 'OLEAGINOSAS' },
        { codigo: 'mp001', preco: 80 },
        { descricao: 'Mel silvestre', categoria: 'SECOS', unidade: 'pote', preco: 10 },
        { descricao: 'Sal', categoria: 'SECOS', unidade: 'kg' },
      ),
      estado,
    );
    expect(p.itens.map((i) => i.situacao)).toEqual(['novo', 'atualizar', 'erro', 'erro', 'erro']);
    expect(p.itens[0].plano).toMatchObject({ acao: 'criar', dados: { nome: 'Açúcar cristal', unidade: 'kg', precoPorEmbalagem: 4.5, fc: 1.02, estoqueMinimo: 2, codigo: 'MP900' } });
    expect(p.itens[1].mudancas).toEqual([{ campo: 'Categoria', antes: 'SECOS', depois: 'Oleaginosas' }]);
    // o mesmo insumo duas vezes (pelo nome e pelo código): a segunda linha é recusada, nunca dois itens
    expect(p.itens[2].erros).toEqual(['Repetido na planilha (linha 3).']);
    expect(p.itens[3].erros).toEqual(['Unidade inválida: pote (use g, kg, ml, L ou und).']);
    expect(p.itens[4].erros).toEqual(['Preço de compra em branco.']);
  });

  it('planilha toda em maiúsculas: descrição e categoria no padrão de escrita, e a descrição igual (sem olhar maiúsculas) acha o mesmo insumo', () => {
    const comCategoriaNoPadrao = { ...estado, insumos: estado.insumos.map((i) => ({ ...i, categoria: 'Secos' })) };
    const planilha = linhas(
      { descricao: 'QUEIJO PEPPER JACK', categoria: 'LATICÍNIOS', unidade: 'kg', preco: 90 },
      { descricao: 'CASTANHA DO PARÁ', categoria: 'SECOS', preco: 80 },
      { descricao: 'GELO SECO KG', categoria: 'BEBIDAS NÃO ALC', unidade: 'kg', preco: 12 },
    );
    const p = previaDosInsumos(planilha, comCategoriaNoPadrao);
    expect(p.itens.map((i) => [i.nome, i.situacao])).toEqual([
      ['Queijo pepper Jack', 'novo'],
      ['Castanha do Pará', 'igual'],
      ['Gelo seco kg', 'novo'],
    ]);
    expect(p.itens[0].plano).toMatchObject({ acao: 'criar', dados: { nome: 'Queijo pepper Jack', categoria: 'Laticínios' } });
    expect(p.itens[2].plano).toMatchObject({ acao: 'criar', dados: { nome: 'Gelo seco kg', categoria: 'Bebidas não alc' } });
    const { insumos } = insumosComAPrevia(comCategoriaNoPadrao.insumos, p);
    expect(insumos).toHaveLength(comCategoriaNoPadrao.insumos.length + 2);
    const segunda = previaDosInsumos(planilha, { ...comCategoriaNoPadrao, insumos });
    expect(segunda.itens.map((i) => i.situacao)).toEqual(['igual', 'igual', 'igual']);
  });

  it('a mesma planilha de novo: tudo "Sem mudança"', () => {
    const planilha = linhas({ descricao: 'Açúcar cristal', categoria: 'SECOS', unidade: 'kg', preco: 4.5, codigo: 'MP900' }, { descricao: 'Castanha do Pará', preco: '90' });
    const primeira = previaDosInsumos(planilha, estado);
    const { insumos } = insumosComAPrevia(estado.insumos, primeira);
    expect(insumos.filter((i) => i.nome === 'Açúcar cristal')).toHaveLength(1);
    const segunda = previaDosInsumos(planilha, { ...estado, insumos });
    expect(segunda.itens.map((i) => i.situacao)).toEqual(['igual', 'igual']);
    expect(insumosComAPrevia(insumos, segunda).alterados).toEqual([]);
  });

  it('preço novo é da dona e avisa quantas receitas e produtos mudam de custo', () => {
    const p = previaDosInsumos(linhas({ descricao: 'Farinha de trigo', preco: '5,80' }), estado);
    expect(p.itens[0].situacao).toBe('atualizar');
    expect(p.itens[0].mudancas).toEqual([{ campo: 'Preço de compra', antes: 'R$ 5,00 / kg', depois: 'R$ 5,80 / kg' }]);
    expect(p.itens[0].avisos).toEqual(['O preço novo muda o custo de 2 receitas e 1 produto que usam este insumo.']);
    expect(p.itens[0].plano).toMatchObject({ acao: 'atualizar', insumo: { precoPorEmbalagem: 5.8, precoDefinido: true, saldo: 2 } });
  });

  it('unidade: com movimentações só dentro da mesma medida; o preço acompanha a unidade', () => {
    expect(previaDosInsumos(linhas({ descricao: 'Farinha de trigo', unidade: 'und' }), estado).itens[0].erros).toEqual([MENSAGEM_UNIDADE_COM_MOVIMENTACAO]);
    const g = previaDosInsumos(linhas({ descricao: 'Farinha de trigo', unidade: 'g' }), estado).itens[0];
    expect(g.situacao).toBe('atualizar');
    expect(g.avisos).toEqual([]);
    expect(g.plano).toMatchObject({ insumo: { unidade: 'g', saldo: 2000 } });
  });

  it('a planilha de insumos da dona (~1.800 linhas) sobre ~1.800 insumos: a prévia é rápida', () => {
    const muitos = Array.from({ length: 1800 }, (_, i) => insumo({ id: `i${i}`, nome: `Insumo número ${i}`, codigo: `MP${i}` }));
    const planilha = Array.from({ length: 1800 }, (_, i) => ({ linha: i + 2, celulas: { codigo: `MP${i}`, descricao: `insumo NÚMERO ${i}.`, preco: i % 2 ? 10 : 11 } }));
    const inicio = performance.now();
    const p = previaDosInsumos(planilha, { insumos: muitos, receitas: [], produtos: [] });
    expect(performance.now() - inicio).toBeLessThan(5000); // folga para máquina carregada (outros testes rodando juntos); uma conta quadrática passaria disso
    expect(p.itens.filter((i) => i.situacao === 'igual')).toHaveLength(900);
    expect(p.itens.filter((i) => i.situacao === 'atualizar')).toHaveLength(900);
  });

  it('código que não confere, nome repetido no cadastro e números inválidos', () => {
    const p = previaDosInsumos(
      linhas(
        { codigo: 'XX9', descricao: 'Castanha do Pará', preco: 80 },
        { descricao: 'Novo', categoria: 'SECOS', unidade: 'kg', preco: 0 },
        { descricao: 'Outro', categoria: 'SECOS', unidade: 'kg', preco: 1, fc: 'abc', estoqueMinimo: -1 },
      ),
      estado,
    );
    expect(p.itens[0].erros).toEqual(['O código não confere com o do cadastro (MP001).']);
    expect(p.itens[1].erros).toEqual(['O preço de compra precisa ser maior que zero.']);
    expect(p.itens[2].erros).toEqual(['O fator de correção precisa ser maior que zero.', 'O estoque mínimo não pode ser negativo.']);
  });
});

describe('importar o estoque (contagem)', () => {
  const estado = (chaves: string[] = []) => ({ insumos: [FARINHA, OVO, CASTANHA], chavesLancadas: new Set(chaves) });

  it('o saldo atual → o contado, convertendo dentro da medida; outra medida e insumo que não existe são erro', () => {
    const p = previaDoEstoque(
      linhas(
        { item: 'farinha de trigo', quantidade: '3500', unidade: 'g', data: '20/10/2026' },
        { item: 'MP001', quantidade: 0, unidade: 'kg' },
        { item: 'Ovo', quantidade: 2, unidade: 'kg' },
        { item: 'Mel silvestre', quantidade: 1, unidade: 'kg' },
        { item: 'Farinha de trigo', quantidade: 1, unidade: 'kg' },
      ),
      'arq1',
      estado(),
    );
    expect(p.itens.map((i) => i.situacao)).toEqual(['atualizar', 'igual', 'erro', 'erro', 'erro']);
    expect(p.itens[0].mudancas).toEqual([{ campo: 'Saldo', antes: '2 kg', depois: '3,5 kg' }]);
    expect(p.itens[0].plano).toEqual({ insumoId: 'farinha', quantidade: 3500, unidade: 'g', chaveDaOperacao: 'importacao:arq1:estoque:2', observacao: 'Contagem de 20/10/2026.' });
    expect(p.itens[2].erros).toEqual(['A unidade kg é de outra medida: o insumo é em und.']);
    expect(p.itens[3].erros).toEqual(['Insumo não encontrado: Mel silvestre.']);
    expect(p.itens[4].erros).toEqual(['Repetido na planilha (linha 2).']);
  });

  it('o lançamento é um ajuste até o contado; a mesma linha do mesmo arquivo nunca lança de novo', () => {
    const p = previaDoEstoque(linhas({ item: 'Farinha de trigo', quantidade: 3, unidade: 'kg' }), 'arq1', estado());
    const nova = movimentacaoDaContagem(p.itens[0].plano!, 'Dona');
    expect(nova).toMatchObject({ tipo: 'ajuste', saldoContado: 3, motivo: 'Importação de planilha', origem: 'importacao', responsavel: 'Dona' });
    const historico: Movimentacao[] = [];
    const feita = aplicarMovimentacao({ saldo: 2, unidade: 'kg' }, historico, nova, { id: 'm1', data: '2026-10-26T10:00:00Z', custoUnitario: 5 });
    expect(feita).toMatchObject({ saldo: 3, repetida: false, movimentacao: { quantidade: 1 } });
    // de novo, com a chave já lançada: "Sem mudança", mesmo que o saldo tenha mudado depois
    const outra = previaDoEstoque(linhas({ item: 'Farinha de trigo', quantidade: 3, unidade: 'kg' }), 'arq1', estado([chaveDaLinhaDoEstoque('arq1', 2)]));
    expect(outra.itens[0]).toMatchObject({ situacao: 'igual', avisos: ['Esta linha deste arquivo já foi importada.'] });
    expect(aplicarMovimentacao({ saldo: 1, unidade: 'kg' }, [feita.movimentacao], nova, { id: 'm2', data: '', custoUnitario: 5 }).repetida).toBe(true);
  });
});

describe('importar receitas', () => {
  const cadastro = { insumos: [FARINHA, OVO, CASTANHA], preparos: [CREME], receitas: [RECEITA_DA_PLANILHA, RECEITA_NOVA] };
  const torta = (x: Record<string, ValorDaCelula> = {}) => ({ receita: 'Torta de castanha', categoria: 'tortas', rendimento: 1.2, unidadeDoRendimento: 'kg', ...x });

  it('receita nova com insumos e preparos prontos, os passos na ordem; a nova de mesmo nome é atualizada', () => {
    const p = previaDasReceitas(
      linhas(
        torta({ ingrediente: 'farinha de trigo', quantidade: '0,5', unidade: 'kg' }),
        torta({ categoria: '', rendimento: '', unidadeDoRendimento: '', ingrediente: 'Creme de baunilha', quantidade: 300, unidade: 'g' }),
        { receita: 'bolo simples.', categoria: 'Sobremesas', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: 'Farinha de trigo', quantidade: 0.6, unidade: 'kg' },
      ),
      linhas({ receita: 'Torta de castanha', ordem: 2, texto: 'Asse.' }, { receita: 'Torta de castanha', ordem: 1, texto: '1. Misture.' }),
      cadastro,
      CATEGORIAS_DE_FABRICA,
    );
    expect(p.itens.map((i) => i.situacao)).toEqual(['novo', 'atualizar']);
    expect(p.itens[0].plano!.receita).toMatchObject({
      titulo: 'Torta de castanha',
      categoria: 'Tortas',
      blocos: [],
      componentes: [
        { tipo: 'insumo', id: 'farinha', quantidade: 0.5, unidade: 'kg' },
        { tipo: 'preparo', id: 'creme', quantidade: 300, unidade: 'g' },
      ],
      rendimento: { quantidade: 1.2, unidade: 'kg' },
      passos: ['Misture.', 'Asse.'],
    });
    expect(p.itens[1].mudancas).toEqual([{ campo: 'Ingredientes', antes: 'Farinha de trigo 0,5 kg', depois: 'Farinha de trigo 0,6 kg' }]);
    // sem passo a passo na planilha, os passos que a receita tem ficam
    expect(p.itens[1].plano!.receita.passos).toEqual(['Misture tudo.']);
    const lista = receitasComAPrevia(cadastro.receitas, p);
    expect(lista.filter((r) => r.titulo === 'Bolo simples')).toHaveLength(1);
    // de novo, com o resultado: nada muda
    const de2 = previaDasReceitas(
      linhas(
        torta({ ingrediente: 'farinha de trigo', quantidade: '0,5', unidade: 'kg' }),
        torta({ ingrediente: 'Creme de baunilha', quantidade: 300, unidade: 'g' }),
      ),
      linhas({ receita: 'Torta de castanha', ordem: 1, texto: 'Misture.' }, { receita: 'Torta de castanha', ordem: 2, texto: 'Asse.' }),
      { ...cadastro, receitas: lista },
      CATEGORIAS_DE_FABRICA,
    );
    expect(de2.itens.map((i) => i.situacao)).toEqual(['igual']);
  });

  it('a célula do Passo a passo com vários passos numerados guarda um passo de cada (14/11/2026)', () => {
    const p = previaDasReceitas(
      linhas(torta({ ingrediente: 'farinha de trigo', quantidade: '0,5', unidade: 'kg' })),
      linhas({ receita: 'Torta de castanha', ordem: 1, texto: '1. Misture. 2. Asse.' }, { receita: 'Torta de castanha', ordem: 2, texto: 'Desenforme.\n4. Sirva.' }),
      cadastro,
      CATEGORIAS_DE_FABRICA,
    );
    expect(p.itens[0].plano!.receita.passos).toEqual(['Misture.', 'Asse.', 'Desenforme.', 'Sirva.']);
  });

  it('ingrediente que não existe recusa a receita com a lista; nada é criado sozinho', () => {
    const p = previaDasReceitas(linhas(torta({ ingrediente: 'Mel silvestre', quantidade: 1, unidade: 'kg' }), torta({ ingrediente: 'Açafrão', quantidade: 1, unidade: 'g' })), [], cadastro, CATEGORIAS_DE_FABRICA);
    expect(p.itens[0]).toMatchObject({ situacao: 'erro', erros: ['Ingredientes não encontrados: Mel silvestre, Açafrão.'], linhas: [2, 3] });
  });

  it('a categoria da receita é conferida na lista do buffet (04/11/2026)', () => {
    const ovo = { ingrediente: 'Ovo', quantidade: 2, unidade: 'und' };
    const p = previaDasReceitas(linhas(torta({ categoria: 'bebidas', ...ovo }), { ...torta(ovo), receita: 'Pudim' }), [], cadastro, ['Bebidas']);
    expect(p.itens[0]).toMatchObject({ situacao: 'novo', plano: { receita: { categoria: 'Bebidas' } } });
    expect(p.itens[1].erros).toEqual(['Categoria inválida: tortas (use Bebidas).']);
  });

  it('ingrediente repetido, categoria inválida, receita da planilha original e passos sem receita', () => {
    const p = previaDasReceitas(
      linhas(
        torta({ ingrediente: 'Ovo', quantidade: 2, unidade: 'und' }),
        torta({ ingrediente: 'ovo ', quantidade: 3, unidade: 'und' }),
        { receita: 'Pudim', categoria: 'Doces', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: 'Ovo', quantidade: 2, unidade: 'und' },
        { receita: 'Torta antiga', categoria: 'Tortas', rendimento: 1, unidadeDoRendimento: 'kg', ingrediente: 'Ovo', quantidade: 2, unidade: 'und' },
      ),
      linhas({ receita: 'Quiche', ordem: 1, texto: 'Asse.' }),
      cadastro,
      CATEGORIAS_DE_FABRICA,
    );
    expect(p.itens.map((i) => i.erros)).toEqual([
      ['Ingrediente repetido nesta receita: ovo (linhas 2 e 3).'],
      ['Categoria inválida: Doces (use Tortas, Saladas, Pratos Principais, Acompanhamentos, Sobremesas).'],
      [MENSAGEM_RECEITA_DA_PLANILHA],
      ['A receita deste passo a passo não está na aba "Receitas".'],
    ]);
  });
});

describe('importar produtos', () => {
  const daPlanilha = produto({ id: 'torta-limao', nome: 'Torta de limão', receitaId: 'torta-antiga', custo: 30, percentualVenda: 40 });
  const informado = produto({ id: 'quiche', nome: 'Quiche', criadoNoAdm: true, modoDePreco: 'informado', precoInformado: 50 });
  const estado = { produtos: [daPlanilha, informado], receitas: [RECEITA_DA_PLANILHA, RECEITA_NOVA], categorias: CATEGORIAS_DE_FABRICA };

  it('novo como o "Novo produto" (preço informado, receita pelo nome); mesmo nome atualiza, nunca duplica', () => {
    const p = previaDosProdutos(
      linhas(
        { nome: 'Bolo de cenoura', categoria: 'sobremesas', preco: 'R$ 45,00', servePessoas: 8, vendidoPor: 'unidade', disponibilidade: 'Fora da vitrine', receita: 'bolo simples' },
        { nome: 'quiche.', preco: '55', descricao: 'Massa amanteigada' },
        { nome: 'TORTA DE LIMÃO', preco: 99, disponibilidade: 'esgotado visível' },
      ),
      estado,
    );
    expect(p.itens.map((i) => i.situacao)).toEqual(['novo', 'atualizar', 'atualizar']);
    expect(p.itens[0].plano!.produto).toMatchObject({ id: 'bolo-de-cenoura', criadoNoAdm: true, modoDePreco: 'informado', precoInformado: 45, categoria: 'Sobremesas', disponibilidade: 'oculto', receitaId: 'bolo', servePessoas: 8 });
    expect(p.itens[1].mudancas).toEqual([
      { campo: 'Descrição', antes: '', depois: 'Massa amanteigada' },
      { campo: 'Preço de venda', antes: 'R$ 50,00', depois: 'R$ 55,00' },
    ]);
    // preço calculado pela planilha: a coluna é ignorada e o preço fica
    expect(p.itens[2].avisos).toEqual([MENSAGEM_PRECO_CALCULADO]);
    expect(p.itens[2].mudancas).toEqual([{ campo: 'Disponibilidade', antes: 'À venda', depois: 'Esgotado visível' }]);
    const { produtos } = produtosComAPrevia(estado.produtos, p);
    expect(produtos).toHaveLength(3);
    const de2 = previaDosProdutos(linhas({ nome: 'Bolo de cenoura', categoria: 'Sobremesas', preco: 45, servePessoas: 8, disponibilidade: 'Fora da vitrine' }), { ...estado, produtos });
    expect(de2.itens[0].situacao).toBe('igual');
  });

  it('erros: nome repetido na planilha, receita que não existe, sem preço no novo, categoria e números inválidos', () => {
    const p = previaDosProdutos(
      linhas(
        { nome: 'Bolo', categoria: 'Sobremesas', preco: 10, receita: 'Receita fantasma' },
        { nome: 'bolo', categoria: 'Sobremesas', preco: 10 },
        { nome: 'Pão', categoria: 'Sobremesas' },
        { nome: 'Pavê', categoria: 'Doces', preco: 10, servePessoas: '2,5' },
        { nome: 'Quiche', receita: 'Bolo simples' },
      ),
      estado,
    );
    expect(p.itens.map((i) => i.erros)).toEqual([
      ['Receita não encontrada: Receita fantasma.'],
      ['Repetido na planilha (linha 2).'],
      ['Informe o preço de venda, maior que zero.'],
      ['Categoria inválida: Doces (use Tortas, Saladas, Pratos Principais, Acompanhamentos, Sobremesas).', 'O número de pessoas que o produto serve deve ser inteiro e maior que zero.'],
      [],
    ]);
    expect(p.itens[4]).toMatchObject({ situacao: 'igual', avisos: [MENSAGEM_RECEITA_DO_EXISTENTE] });
  });

  it('o resumo conta criados, atualizados, sem mudança e recusados', () => {
    const p = previaDosProdutos(linhas({ nome: 'Novo', categoria: 'Tortas', preco: 1 }, { nome: 'Quiche' }, { nome: 'X', categoria: 'Y' }), estado);
    expect(resumoDaPrevia(p)).toMatchObject({ criados: 1, atualizados: 0, semMudanca: 1, recusados: [{ linhas: [4], nome: 'X' }] });
  });

  it('a categoria é conferida na lista do buffet (04/11/2026): a dele entra, a que não existe é recusada listando as dele', () => {
    const doBuffet = { ...estado, categorias: ['Bebidas', 'Tortas'] };
    const p = previaDosProdutos(linhas({ nome: 'Suco de uva', categoria: 'bebidas', preco: 12 }, { nome: 'Pavê', categoria: 'Sobremesas', preco: 10 }), doBuffet);
    expect(p.itens[0]).toMatchObject({ situacao: 'novo', plano: { produto: { categoria: 'Bebidas' } } });
    expect(p.itens[1].erros).toEqual(['Categoria inválida: Sobremesas (use Bebidas, Tortas).']);
  });

  it('o produto que já existe aceita a categoria que tem gravada, mesmo fora da lista do buffet (dado antigo)', () => {
    const antigo = { ...estado, produtos: [{ ...informado, categoria: 'Doces antigos' }], categorias: ['Tortas'] };
    const p = previaDosProdutos(linhas({ nome: 'Quiche', categoria: 'doces antigos', preco: 60 }), antigo);
    expect(p.itens[0]).toMatchObject({ situacao: 'atualizar', plano: { produto: { categoria: 'Doces antigos', precoInformado: 60 } } });
  });
});
