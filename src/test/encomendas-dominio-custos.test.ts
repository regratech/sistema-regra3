import { describe, expect, it } from 'vitest';
import { PRODUTOS_DA_PLANILHA, RECEITAS } from '@/test/fixtures-encomendas/semente';
import { arredondar } from '@/encomendas/dominio/dinheiro';
import { calcularReceita, custoDoProduto, normalizarNome, origemDoCusto, precoPeloCusto } from '@/encomendas/dominio/custos';

const receita = (id: string) => RECEITAS.find((r) => r.id === id)!;
const produto = (nome: string) => PRODUTOS_DA_PLANILHA.find((p) => p.nome === nome)!;
const nomeDaLigacao = (id: string, linha: string) => {
  const r = receita(id);
  for (const b of r.blocos) {
    const j = b.ingredientes.findIndex((i) => normalizarNome(i[0]) === normalizarNome(linha));
    if (j >= 0) return b.ligacoes[j] === null ? null : r.blocos[b.ligacoes[j]!].nome;
  }
  throw new Error('linha não encontrada');
};

describe('ligações entre preparos', () => {
  it('liga pelo nome e, sem nome igual, pelo preço', () => {
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Base doce assada 25cm')).toBe('Base doce assada 25cm');
    expect(nomeDaLigacao('cheesecake-assada-frutas-vermel', 'base doce  - assar')).toBe('Sablé - Massa doce');
    expect(nomeDaLigacao('torta-de-limao-e-merengue', 'Farinha de trigo')).toBeNull();
  });
  it('Beef Wellington: o mignon selado com mostarda dijon vem do preparo Duxelles, como na planilha (F8 = C34; decisão da dona, 07/10/2026)', () => {
    expect(nomeDaLigacao('beef-wellington', 'mignon selado com mostarda dijon')).toBe('Duxelles');
  });
});

describe('exceções de ligação', () => {
  it('Base liquida do Tuille de Gergelim fica sem ligação (decisão da dona, 06/10/2026)', () => {
    const r = receita('torta-mousse-de-alho-poro');
    const b = r.blocos.find((x) => x.nome === 'Tuille de Gergelim')!;
    const j = b.ingredientes.findIndex((i) => normalizarNome(i[0]) === 'base liquida');
    expect(j).toBeGreaterThanOrEqual(0);
    expect(b.ligacoes[j]).toBeNull();
    expect(b.ingredientes[j][5]).toBe(33.89);
  });
});

describe('conta da receita', () => {
  it('sem preços editados, a Torta de Limão dá o total da planilha', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), {});
    expect(arredondar(principal.total)).toBe(31.38);
    expect(principal.peso).toBe(1800);
  });
  it('mudar a manteiga muda a base e a torta', () => {
    const [principal] = calcularReceita(receita('torta-de-limao-e-merengue'), { 'manteiga sem sal': 60 });
    expect(arredondar(principal.total)).toBe(32.38); // base: 100 g × R$ 10/kg a mais = + R$ 1,00
  });
  it('sem preço editado, o custo do produto é o da planilha', () => {
    const p = produto('Torta de Limão com Merengue Tostado - 20cm');
    expect(custoDoProduto(p, receita('torta-de-limao-e-merengue'), {})).toBe(18.3);
    expect(origemDoCusto(p, receita('torta-de-limao-e-merengue'), {})).toBe('planilha');
  });
  it('com um ingrediente da receita editado, o custo do produto = custo por kg da receita × peso da receita', () => {
    const p = produto('Torta de Limão com Merengue Tostado - 20cm');
    const precos = { 'manteiga sem sal': 60 };
    expect(arredondar(custoDoProduto(p, receita('torta-de-limao-e-merengue'), precos))).toBe(18.89); // 32,381 ÷ 1800 g × 1050 g
    expect(origemDoCusto(p, receita('torta-de-limao-e-merengue'), precos)).toBe('receita');
  });
  it('preço editado de ingrediente que a receita não usa não muda nada', () => {
    const p = produto('Torta de Limão com Merengue Tostado - 20cm');
    expect(custoDoProduto(p, receita('torta-de-limao-e-merengue'), { 'camarao limpo medio sem casca e eviscerado': 120 })).toBe(18.3);
    expect(origemDoCusto(p, receita('torta-de-limao-e-merengue'), { 'camarao limpo medio sem casca e eviscerado': 120 })).toBe('planilha');
  });
  it('só contam os preparos usados a partir do principal (seguindo as ligações)', () => {
    const p = produto('Beef Wellington');
    const r = receita('beef-wellington');
    // "filé mignon medalhão selado" só aparece no preparo "Mignon selado com mostarda dijon", que a montagem não usa
    expect(origemDoCusto(p, r, { 'file mignon medalhao selado': 100 })).toBe('planilha');
    // "cogumelo paris" está no Duxelles, usado pela montagem duas vezes
    expect(origemDoCusto(p, r, { 'cogumelo paris': 90 })).toBe('receita');
    expect(custoDoProduto(p, r, { 'cogumelo paris': 85 })).toBeCloseTo((271.1988 / 2150) * 1900, 6); // mesmo preço da planilha: conta da receita
  });
  it('sem receita, usa o custo da planilha', () => {
    expect(custoDoProduto({ ...produto('Beef Wellington'), receitaId: undefined }, undefined, {})).toBe(261.11);
  });
  it('preço pelo custo', () => {
    expect(precoPeloCusto(5, 100)).toBe(50);
  });
});

describe('linhas da planilha que não seguem quantidade × preço ÷ 1000', () => {
  it('Torta de Camarão: o recheio fica com a quantidade em branco, como na planilha, e o total é 10,997', () => {
    const r = receita('torta-de-camarao-25cm');
    const [principal] = calcularReceita(r, {});
    const recheio = principal.linhas.find((l) => normalizarNome(l.nome) === 'recheio de camarao')!;
    expect(recheio.qtdLiquida).toBeNull();
    expect(recheio.qtdBruta).toBe(0);
    expect(recheio.custo).toBe(0);
    expect(principal.total).toBeCloseTo(10.997, 6);
    expect(custoDoProduto(produto('Torta de Camarão - 20cm'), r, {})).toBe(52.13);
  });
  it('linha em unidade (und): custo = quantidade × preço, sem ÷ 1000 (flores da Cheesecake: 2 × R$ 1,60)', () => {
    const [principal] = calcularReceita(receita('cheesecake-assada-frutas-vermel'), {});
    const flores = principal.linhas.find((l) => l.nome === 'flores')!;
    expect(flores.custo).toBeCloseTo(3.2, 6);
    const [comPreco] = calcularReceita(receita('cheesecake-assada-frutas-vermel'), { flores: 2 });
    expect(comPreco.linhas.find((l) => l.nome === 'flores')!.custo).toBeCloseTo(4, 6);
    expect(precoPeloCusto(5, 2, 'und')).toBe(2.5);
  });
  it('custo digitado na planilha fica: caldo de legumes do Couscous hidratado custa R$ 3,03', () => {
    const [, hidratado] = calcularReceita(receita('couscous-marroquino-fruta-seca'), {});
    const caldo = hidratado.linhas.find((l) => l.nome === 'caldo de legumes artesanal')!;
    expect(caldo.custo).toBe(3.03);
    expect(hidratado.total).toBeCloseTo(26.505, 6);
  });
});
