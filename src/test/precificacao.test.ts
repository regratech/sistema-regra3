// A conta da precificação contra os números da planilha "Construção de preço"
// da Regra 3 (exemplo de 1.200 convidados que vem nela).
import { describe, expect, it } from 'vitest';
import {
  EQUIPE_PADRAO, PERCENTUAIS_PADRAO, arredondarComoExcel, avisosDoOrcamento, calcularOrcamento,
  custoBaseDaReceita, orcamentoNovo, problemaNoOrcamento, quantidadeDaFuncao,
  type ItemDoOrcamento, type Orcamento,
} from '@/lib/precificacao';

// As verbas da planilha (3 + 1,50 + 1): o orçamento novo nasce com elas zeradas desde 16/10/2026.
// A planilha não tem produção a mais (o orçamento novo nasce com 10% desde 22/10/2026).
const base = (o: Partial<Orcamento> = {}): Orcamento => ({
  ...orcamentoNovo({ empresaId: 'e1' }), verba_bebida: 3, verba_gelo: 1.5, verba_descartaveis: 1, producao_pct: 0,
  nome: 'Teste', lead_id: 'n1', ...o,
});

// Um prato que, para 1.200 convidados, custa R$ 7.234 (o "Custo de Alimentos" da
// planilha): 1.200 x 1 unidade x R$ 7.234 / 1.200.
const prato: ItemDoOrcamento = {
  receita_id: 'r1', nome: 'Prato', categoria: 'Entradas', medida: 'un', porcao: 1, fator_correcao: 1,
  custo_unidade: 7234 / 1200,
};

describe('a planilha, de ponta a ponta (1.200 convidados)', () => {
  const r = calcularOrcamento(base({ convidados: 1200 }), [prato], EQUIPE_PADRAO);

  it('a equipe dá R$ 32.810 e 207 pessoas (a planilha errava para 239)', () => {
    expect(r.maoDeObra).toBeCloseTo(32810, 2);
    expect(r.pessoasDaEquipe).toBe(207);
    const atendentes = r.equipe.find((l) => l.funcao.funcao === 'Garçom')!;
    expect(atendentes.quantidade).toBe(120);
  });

  it('CMV, louças e verba extra como na planilha', () => {
    // 7.234 + 1.200 x (3 + 1,50 + 1) = 13.834.
    expect(r.cmv).toBeCloseTo(13834, 2);
    expect(r.loucas).toBeCloseTo(6917, 2);
    expect(r.extra).toBeCloseTo(1537.11, 2);
    expect(r.custoTotal).toBeCloseTo(55098.11, 2);
  });

  it('a cascata chega a R$ 152.364,67, R$ 126,97 por convidado', () => {
    expect(r.cascata.comMargem).toBeCloseTo(122440.25, 2);
    expect(r.cascata.comComissao).toBeCloseTo(124939.03, 2);
    expect(r.cascata.preco).toBeCloseTo(152364.67, 2);
    expect(r.cascata.imposto).toBeCloseTo(27425.64, 2);
    expect(r.precoPorConvidado).toBeCloseTo(126.97, 2);
    expect(r.markup).toBeCloseTo(2.7653, 4);
  });

  it('a margem se divide em despesas fixas, investimento e lucro', () => {
    expect(r.divisao.despesasFixas).toBeCloseTo(30610.06, 2);
    expect(r.divisao.investimento).toBeCloseTo(6122.01, 2);
    expect(r.divisao.lucro).toBeCloseTo(30610.06, 2);
    expect(r.divisao.lucroPct).toBe(25);
  });

  it('CMV e equipe em % do valor sem imposto, para comparar com o alvo', () => {
    // A planilha media sobre o preço com imposto (9,08% e 21,53%); o alvo vale sem o imposto.
    expect(r.valorSemImposto).toBeCloseTo(124939.03, 2);
    expect(r.cmvPct).toBeCloseTo((13834 * 100) / 124939.0275, 4);
    expect(r.maoDeObraPct).toBeCloseTo((32810 * 100) / 124939.0275, 4);
  });

  it('o preço que cada bloco sozinho sugere: custo ÷ alvo, com o imposto por cima', () => {
    // CMV 13.834 ÷ 18% = 76.855,56 sem imposto (a "sugestão de venda pelo CMV" da planilha) ÷ 0,82.
    expect(r.pilares.cmv).toBeCloseTo(76855.5556 / 0.82, 2);
    expect(r.pilares.equipe).toBeCloseTo(205062.5 / 0.82, 2);
  });
});

describe('produção a mais', () => {
  it('o orçamento novo nasce com 10% e o prato sai 1,1 por convidado', () => {
    expect(orcamentoNovo({ empresaId: 'e1' }).producao_pct).toBe(10);
    const penne: ItemDoOrcamento = { ...prato, medida: 'g', porcao: 100, fator_correcao: 1, custo_unidade: 0.02 };
    const r = calcularOrcamento(base({ convidados: 10, producao_pct: 10 }), [penne], []);
    expect(r.itens[0].totalNaMedida).toBeCloseTo(1100, 6);
    expect(r.alimentos).toBeCloseTo(22, 6);
    // O que se serve por convidado não muda.
    expect(r.gramasPorConvidado).toBe(100);
  });

  it('não mexe nas verbas por convidado nem na equipe', () => {
    const r = calcularOrcamento(base({ convidados: 10, producao_pct: 10 }), [], []);
    expect(r.verbas.total).toBeCloseTo(55, 6);
  });

  it('fora de 0 a 100 impede gravar', () => {
    expect(problemaNoOrcamento(base({ producao_pct: -1 }), [])).toMatch(/produção a mais/);
    expect(problemaNoOrcamento(base({ producao_pct: 10 }), [])).toBeNull();
  });
});

describe('equipe', () => {
  it('arredonda para o mais próximo, como o ROUND do Excel', () => {
    const atendente = { funcao: 'Atendente', proporcao: 10, quantidade: null, diarias: 1, valor_diaria: 160 };
    expect(quantidadeDaFuncao(atendente, 104)).toBe(10);
    expect(quantidadeDaFuncao(atendente, 105)).toBe(11);
    expect(arredondarComoExcel(0.5)).toBe(1);
    expect(quantidadeDaFuncao({ ...atendente, proporcao: null, quantidade: 2 }, 500)).toBe(2);
  });

  it('a alimentação da equipe entra no CMV por pessoa e diária', () => {
    const equipe = [{ funcao: 'Garçom', proporcao: null, quantidade: 3, diarias: 2, valor_diaria: 100 }];
    const r = calcularOrcamento(base({ convidados: 10, alimentacao_equipe: 20 }), [], equipe);
    expect(r.pessoasDaEquipe).toBe(6);
    expect(r.alimentacaoEquipe).toBe(120);
    expect(r.maoDeObra).toBe(600);
  });
});

describe('pratos', () => {
  it('porção x convidados x fator de correção x custo por grama', () => {
    // Penne: 100 g por convidado, FC 0,5 (compra metade), R$ 28/kg, 10 convidados = R$ 14.
    const penne: ItemDoOrcamento = { ...prato, medida: 'g', porcao: 100, fator_correcao: 0.5, custo_unidade: 0.028 };
    const r = calcularOrcamento(base({ convidados: 10, verba_bebida: 0, verba_gelo: 0, verba_descartaveis: 0 }), [penne], []);
    expect(r.alimentos).toBeCloseTo(14, 6);
    expect(r.itens[0].totalNaMedida).toBe(500);
    expect(r.gramasPorConvidado).toBe(100);
  });

  it('prato sem custo vira aviso e não entra na soma', () => {
    const o = base({ convidados: 10 });
    const r = calcularOrcamento(o, [{ ...prato, custo_unidade: null }], []);
    expect(r.alimentos).toBe(0);
    expect(avisosDoOrcamento(o, r)).toContain('1 prato está sem custo: falta o preço de algum produto da ficha.');
  });

  it('custo da receita: pela ficha; sem ficha, pela planilha; ficha incompleta, nada', () => {
    const produtos = new Map([['p1', { fator_correcao: 1 }]]);
    const precos = new Map([['p1', { precoBase: 0.02, fonte: 'meu' as const, estimado: false }]]);
    const receita = { rendimento: 1000, custo_medio: 30 };
    expect(custoBaseDaReceita(receita, [{ produto_id: 'p1', quantidade: 500 }], produtos, precos)).toBeCloseTo(0.01, 9);
    expect(custoBaseDaReceita(receita, [], produtos, precos)).toBeCloseTo(0.03, 9);
    expect(custoBaseDaReceita(receita, [{ produto_id: 'x', quantidade: 1 }], produtos, precos)).toBeNull();
  });
});

describe('padrões e conferências', () => {
  it('margem e imposto vêm do Financeiro quando cadastrados', () => {
    expect(orcamentoNovo({ empresaId: null }).margem_pct).toBe(PERCENTUAIS_PADRAO.margem_pct);
    const doFinanceiro = orcamentoNovo({ empresaId: 'e1', margemDoFinanceiro: 48, impostoDoFinanceiro: 6 });
    expect(doFinanceiro.margem_pct).toBe(48);
    expect(doFinanceiro.imposto_pct).toBe(6);
    expect(orcamentoNovo({ empresaId: 'e1', margemDoFinanceiro: 0 }).margem_pct).toBe(55);
  });

  it('não grava sem nome, sem convidados ou com percentual de 100', () => {
    expect(problemaNoOrcamento(base({ nome: ' ' }), [])).toMatch(/nome/);
    expect(problemaNoOrcamento(base({ convidados: 0 }), [])).toMatch(/convidados/);
    expect(problemaNoOrcamento(base({ imposto_pct: 100 }), [])).toMatch(/imposto/);
    expect(problemaNoOrcamento(base(), [])).toBeNull();
  });

  it('o orçamento do buffet é sempre de um cliente ou negócio; o da Regra 3, não', () => {
    expect(problemaNoOrcamento(base({ lead_id: null }), [])).toMatch(/cliente ou o negócio/);
    expect(problemaNoOrcamento(base({ lead_id: null, cliente_id: 'c1' }), [])).toBeNull();
    expect(problemaNoOrcamento(base({ lead_id: null, empresa_id: null }), [])).toBeNull();
    expect(orcamentoNovo({ empresaId: 'e1' }).tipo).toBe('simulacao');
  });
});

describe('diárias pela equipe do buffet (14/10/2026)', () => {
  it('mediana por função, só de quem está ativo e tem diária; funções parecidas usam a do cadastro', async () => {
    const { diariasDaEquipe, diariaDaFuncao, comDiariasDaEquipe } = await import('@/lib/precificacao');
    const mapa = diariasDaEquipe([
      { funcoes: ['Garçom'], diaria: 150, ativo: true },
      { funcoes: ['Garçom', 'Bartender'], diaria: 200, diaria_por_funcao: { Garçom: 200, Bartender: 260 }, ativo: true },
      { funcoes: ['garcom'], diaria: 900, ativo: true },
      { funcoes: ['Garçom'], diaria: 50, ativo: false },
      { funcoes: ['Cozinheiro'], diaria: null, ativo: true },
      { funcoes: ['Cozinheiro'], diaria: 180, ativo: true },
    ]);
    expect(diariaDaFuncao('Garçom', mapa)).toMatchObject({ diaria: 200, pessoas: 3 });
    expect(diariaDaFuncao('Garçom bilíngue', mapa)?.diaria).toBe(200);
    expect(diariaDaFuncao('Cozinheiro extra produção', mapa)?.diaria).toBe(180);
    expect(diariaDaFuncao('Maître', mapa)).toBeNull();
    const equipe = comDiariasDaEquipe(EQUIPE_PADRAO, mapa);
    expect(equipe.find((f) => f.funcao === 'Garçom')?.valor_diaria).toBe(200);
    expect(equipe.find((f) => f.funcao === 'Maître')?.valor_diaria).toBe(250);
  });

  it('despesa fixa do Financeiro entra no orçamento novo', () => {
    expect(orcamentoNovo({ empresaId: 'e1', despesasFixasDoFinanceiro: 31.27 }).despesas_fixas_pct).toBe(31.3);
    expect(orcamentoNovo({ empresaId: 'e1', despesasFixasDoFinanceiro: null }).despesas_fixas_pct).toBe(25);
  });
});

describe('equipe padrão do buffet (15/10/2026)', () => {
  it('o orçamento novo nasce com a equipe padrão; diária em branco segue a equipe e depois a planilha', async () => {
    const { diariasDaEquipe, equipeInicial } = await import('@/lib/precificacao');
    const mapa = diariasDaEquipe([{ funcoes: ['Garçom'], diaria: 210, ativo: true }]);
    const equipe = equipeInicial([
      { funcao: 'Garçom', proporcao: 15, quantidade: null, diarias: 1, valor_diaria: null },
      { funcao: 'Maître', proporcao: 150, quantidade: null, diarias: 1, valor_diaria: null },
      { funcao: 'Chef', proporcao: null, quantidade: 1, diarias: 2, valor_diaria: 400 },
      { funcao: 'Segurança', proporcao: null, quantidade: 2, diarias: 1, valor_diaria: null },
    ], mapa);
    expect(equipe.map((f) => f.valor_diaria)).toEqual([210, 250, 400, 0]);
    expect(equipe[0].proporcao).toBe(15);
    // Sem equipe padrão: a da planilha, com as diárias da equipe.
    expect(equipeInicial([], mapa).find((f) => f.funcao === 'Garçom')).toMatchObject({ proporcao: 10, valor_diaria: 210 });
  });

  it('salvar como padrão deixa em branco a diária igual à da equipe e tira linha sem nome', async () => {
    const { diariasDaEquipe, comoPadrao } = await import('@/lib/precificacao');
    const mapa = diariasDaEquipe([{ funcoes: ['Garçom'], diaria: 210, ativo: true }]);
    const padrao = comoPadrao([
      { funcao: ' Garçom ', proporcao: 15, quantidade: null, diarias: 1, valor_diaria: 210 },
      { funcao: 'Maître', proporcao: 150, quantidade: null, diarias: 1, valor_diaria: 300 },
      { funcao: '  ', proporcao: null, quantidade: 1, diarias: 1, valor_diaria: 0 },
    ], mapa);
    expect(padrao).toEqual([
      { funcao: 'Garçom', proporcao: 15, quantidade: null, diarias: 1, valor_diaria: null },
      { funcao: 'Maître', proporcao: 150, quantidade: null, diarias: 1, valor_diaria: 300 },
    ]);
  });
});

describe('diária por função (15/10/2026)', () => {
  it('a pessoa entra em cada função com a diária daquela função, nunca com a de outra', async () => {
    const { diariasDaEquipe, diariaDaFuncao } = await import('@/lib/precificacao');
    const mapa = diariasDaEquipe([
      { funcoes: ['Garçom', 'Bartender'], diaria: 240, diaria_por_funcao: { Garçom: 240, Bartender: 300 }, ativo: true },
      // Duas funções e só a diária única: não se sabe quanto cobra em cada uma.
      { funcoes: ['Garçom', 'Copeiro'], diaria: 500, ativo: true },
      // Uma função só: a diária única é a dela.
      { funcoes: ['Copeiro'], diaria: 150, ativo: true },
    ]);
    expect(diariaDaFuncao('Garçom', mapa)).toMatchObject({ diaria: 240, pessoas: 1 });
    expect(diariaDaFuncao('Bartender', mapa)?.diaria).toBe(300);
    expect(diariaDaFuncao('Copeiro', mapa)).toMatchObject({ diaria: 150, pessoas: 1 });
  });
});

describe('padrões do orçamento do buffet (16/10/2026)', () => {
  it('o orçamento novo nasce com o padrão do buffet; o que ele não gravou vem da planilha', async () => {
    const { orcamentoNovo, PADRAO_DA_PLANILHA } = await import('@/lib/precificacao');
    const o = orcamentoNovo({
      empresaId: 'e1', margemDoFinanceiro: 50, impostoDoFinanceiro: 6,
      padrao: { verba_bebida: 4, comissao_pct: 3, loucas_pct: null, despesas_fixas_pct: 20 },
    });
    expect(o).toMatchObject({ verba_bebida: 4, comissao_pct: 3, verba_gelo: PADRAO_DA_PLANILHA.verba_gelo, loucas_pct: 9 });
    // Margem e imposto continuam vindo do Financeiro, nunca do padrão.
    expect(o).toMatchObject({ margem_pct: 50, imposto_pct: 6 });
    // Despesa fixa: sem a conta do Financeiro, a do padrão; com ela, a do Financeiro.
    expect(o.despesas_fixas_pct).toBe(20);
    expect(orcamentoNovo({ empresaId: 'e1', despesasFixasDoFinanceiro: 31.27, padrao: { despesas_fixas_pct: 20 } }).despesas_fixas_pct).toBe(31.3);
    // Sem padrão nenhum, é a planilha de sempre.
    expect(orcamentoNovo({ empresaId: 'e1' })).toMatchObject({ verba_bebida: 0, verba_gelo: 0, verba_descartaveis: 0, comissao_pct: 2 });
  });

  it('salvar como padrão leva só as verbas e referências, e os limites são os da tela', async () => {
    const { orcamentoNovo, comoPadraoDoOrcamento, camposErradosDoPadrao, PADRAO_DA_PLANILHA } = await import('@/lib/precificacao');
    const p = comoPadraoDoOrcamento({ ...orcamentoNovo({ empresaId: 'e1' }), verba_gelo: 2, margem_pct: 40 });
    expect(p.verba_gelo).toBe(2);
    expect(p).not.toHaveProperty('margem_pct');
    expect(camposErradosDoPadrao(PADRAO_DA_PLANILHA)).toEqual([]);
    expect(camposErradosDoPadrao({ ...PADRAO_DA_PLANILHA, cmv_alvo_pct: 0, comissao_pct: 100, verba_gelo: -1 }))
      .toEqual(['verba_gelo', 'comissao_pct', 'cmv_alvo_pct']);
  });
});

describe('profissional vinculado à função (15/10/2026)', () => {
  it('só quem tem a função na aba Equipe, e o valor daquela função', async () => {
    const { funcaoDaPessoa, diariaDaPessoa, aptoParaFuncao } = await import('@/lib/precificacao');
    const rita = { id: 'p1', nome: 'Rita', funcoes: ['garcom', 'Bartender'], diaria: 200, diaria_por_funcao: { garcom: 220, Bartender: 280 }, ativo: true };
    const ze = { id: 'p2', nome: 'Zé', funcoes: ['Cozinheiro'], diaria: 350, ativo: true };
    // Sem acento e em caixa baixa é a mesma função.
    expect(funcaoDaPessoa(rita, 'Garçom')).toBe('garcom');
    // Cada função com o valor dela, nunca a diária padrão.
    expect(diariaDaPessoa(rita, 'Garçom')).toBe(220);
    expect(diariaDaPessoa(rita, 'Bartender')).toBe(280);
    // Parecida não vale: cozinheiro não entra como Chef, garçom não entra como bilíngue.
    expect(funcaoDaPessoa(ze, 'Chef')).toBeNull();
    expect(funcaoDaPessoa(rita, 'Garçom bilíngue')).toBeNull();
    expect(diariaDaPessoa(ze, 'Chef')).toBeNull();
    // Quem faz uma coisa só e tem só a diária única: é o valor daquela função.
    expect(diariaDaPessoa(ze, 'Cozinheiro')).toBe(350);
    // Com duas funções e sem o valor desta, não chuta a padrão.
    expect(diariaDaPessoa({ ...rita, diaria_por_funcao: { Bartender: 280 } }, 'Garçom')).toBeNull();
    // Inativo não é apto.
    expect(aptoParaFuncao(ze, 'Cozinheiro')).toBe(true);
    expect(aptoParaFuncao({ ...ze, ativo: false }, 'Cozinheiro')).toBe(false);
  });
});
