// A matemática do método, conferida contra a planilha
// "25.Regra-3-Ferramenta-de-reajuste-de-preco_3.0.xlsx".
//
// Estas contas são o produto: se o ponto de equilíbrio sair errado, o buffet
// fecha o mês achando que lucrou. Por isso elas vivem em funções puras e são o
// único ponto do módulo com teste automatizado.
import { describe, it, expect } from 'vitest';
import {
  calcularPainel, dividirEmParcelas, paraNumero, simular, somarMeses,
  statusDaParcela, valorAnualDe, valorMensalDe, contaNoMes, parcelamentoDe, totalDoParcelamento,
  custoNoMes, parcelaNoMes, horizonteDeMeses, rotuloMes, type ConfigFinanceiro,
  LANCAMENTOS_VAZIO, despesaFixaDoMes, janelaDe, lancavel, mesAberto, mesAnterior,
  dataBr, rotuloJanela,
  mesesParaSeletor, montarLancamentos, pendenciasDoMes, posicaoNoCiclo, removidasDoMes, valorDoMes,
  faltaDaParcela, quitada, recebidoDaParcela, recebidoDaReceita, ultimoRecebimento,
  vencimentosAteOEvento,
  type Parcela, type Recebimento,
} from '@/lib/financeiro';

const config: ConfigFinanceiro = {
  empresa_id: 'x',
  margem_contribuicao_pct: 50,
  dias_produtivos: 22,
  horas_produtivas: 8,
  aliquota_imposto_pct: 6,
  meta_lucro_mensal: 0,
  valor_medio_evento: null,
};

describe('custo fixo: periodicidade', () => {
  it('converte para o mês e para o ano', () => {
    // A conta que chega uma vez por ano pesa 1/12 no mês.
    expect(valorMensalDe(1200, 'anual')).toBe(100);
    expect(valorAnualDe(1200, 'anual')).toBe(1200);

    expect(valorMensalDe(1200, 'semestral')).toBe(200);
    expect(valorAnualDe(1200, 'semestral')).toBe(2400);

    expect(valorMensalDe(4500, 'mensal')).toBe(4500);
    expect(valorAnualDe(4500, 'mensal')).toBe(54000);

    expect(valorMensalDe(900, 'trimestral')).toBe(300);
    expect(valorAnualDe(900, 'trimestral')).toBe(3600);
  });
});

describe('painel (bloco MFL da planilha)', () => {
  const painel = calcularPainel({
    despesaFixaMensal: 4800,
    despesaFixaAnual: 57600,
    faturamentoBrutoAnual: 600000,
    eventosNoPeriodo: 20,
    config,
  });

  it('tira o imposto do bruto para achar o líquido (Faturamento!O11/O12)', () => {
    expect(painel.impostoAnual).toBe(36000);            // 600.000 × 6%
    expect(painel.faturamentoLiquidoAnual).toBe(564000);
  });

  it('mede a despesa fixa contra a receita LÍQUIDA (Custo fixo!H9)', () => {
    expect(painel.margemDespesaFixaPct).toBeCloseTo(10.2128, 3); // 100 × 57.600/564.000
  });

  it('parte a despesa fixa por dia e por hora produtivos (G13/H13)', () => {
    expect(painel.custoPorDiaProdutivo).toBeCloseTo(218.1818, 3); // 4.800 / 22
    expect(painel.custoPorHoraProdutiva).toBeCloseTo(27.2727, 3); // ÷ 8
  });

  it('acha o ponto de equilíbrio pela margem de contribuição (G17)', () => {
    expect(painel.pontoEquilibrio).toBe(9600);   // 4.800 / 0,5
  });

  it('usa o ticket médio REAL quando nenhum foi informado (F20)', () => {
    expect(painel.valorMedioEvento).toBe(30000); // 600.000 / 20 eventos
    expect(painel.mcPorEvento).toBe(15000);      // × 50%
    expect(painel.eventosParaEquilibrio).toBeCloseTo(0.32, 2);
  });

  it('prefere o ticket informado ao real', () => {
    const comTicket = calcularPainel({
      despesaFixaMensal: 4800,
      despesaFixaAnual: 57600,
      faturamentoBrutoAnual: 600000,
      eventosNoPeriodo: 20,
      config: { ...config, valor_medio_evento: 40000 },
    });
    expect(comTicket.valorMedioEvento).toBe(40000);
  });

  it('transforma meta de lucro em meta de venda bruta (G23/H23/G26/H26)', () => {
    const comMeta = calcularPainel({
      despesaFixaMensal: 4800,
      despesaFixaAnual: 57600,
      faturamentoBrutoAnual: 600000,
      eventosNoPeriodo: 20,
      config: { ...config, meta_lucro_mensal: 10000 },
    });
    expect(comMeta.resultadoAAlcancar).toBe(14800);          // 10.000 + 4.800
    expect(comMeta.metaVendaLiquida).toBe(29600);            // ÷ 0,5
    expect(comMeta.metaVendaBruta).toBeCloseTo(31489.36, 2); // ÷ (1 − 6%)
    expect(comMeta.eventosParaMeta).toBeCloseTo(1.0496, 3);  // ÷ 30.000
  });

  it('não divide por zero quando ainda não há faturamento', () => {
    const vazio = calcularPainel({
      despesaFixaMensal: 4800,
      despesaFixaAnual: 57600,
      faturamentoBrutoAnual: 0,
      eventosNoPeriodo: 0,
      config,
    });
    expect(vazio.valorMedioEvento).toBeNull();
    expect(vazio.eventosParaEquilibrio).toBeNull();
    expect(vazio.margemDespesaFixaPct).toBeNull();
    expect(vazio.pontoEquilibrio).toBe(9600);  // este continua valendo
  });
});

describe('simulação', () => {
  it('diz quanto faturar para chegar ao lucro desejado', () => {
    const r = simular({
      despesaFixaMensal: 4800,
      margemContribuicaoPct: 50,
      aliquotaPct: 6,
      lucroDesejado: 10000,
      ticketMedio: 30000,
      eventosPlanejados: 2,
      jaFaturado: 0,
    });
    expect(r.faturamentoNecessario).toBeCloseTo(31489.36, 2);
    expect(r.eventosNecessarios).toBeCloseTo(1.0496, 3);
  });

  it('faz o caminho inverso: quanto sobra com N eventos', () => {
    const r = simular({
      despesaFixaMensal: 4800,
      margemContribuicaoPct: 50,
      aliquotaPct: 6,
      lucroDesejado: 0,
      ticketMedio: 30000,
      eventosPlanejados: 2,
      jaFaturado: 0,
    });
    // 60.000 brutos → 56.400 líquidos → 28.200 de margem → menos 4.800 fixos.
    expect(r.lucroNoCenario).toBeCloseTo(23400, 2);
  });

  it('desconta o que o mês já tem faturado', () => {
    const r = simular({
      despesaFixaMensal: 4800,
      margemContribuicaoPct: 50,
      aliquotaPct: 6,
      lucroDesejado: 10000,
      ticketMedio: 30000,
      eventosPlanejados: 2,
      jaFaturado: 20000,
    });
    expect(r.diferencaParaOJaFaturado).toBeCloseTo(11489.36, 2);
  });
});

describe('parcelamento', () => {
  it('divide sem perder centavo', () => {
    const p = dividirEmParcelas(1000, 3);
    expect(p).toEqual([333.34, 333.33, 333.33]);
    expect(p.reduce((s, x) => s + x, 0)).toBeCloseTo(1000, 10);
  });

  it('devolve o valor inteiro em 1x', () => {
    expect(dividirEmParcelas(32500, 1)).toEqual([32500]);
  });

  it('fecha a conta também com valor quebrado', () => {
    const p = dividirEmParcelas(32500, 3);
    expect(p.reduce((s, x) => s + x, 0)).toBeCloseTo(32500, 10);
  });

  it('anda de mês em mês respeitando o fim do mês', () => {
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(somarMeses('2026-09-19', 2)).toBe('2026-11-19');
    expect(somarMeses('2026-12-15', 1)).toBe('2027-01-15');
  });
});

describe('situação da parcela', () => {
  const hoje = '2026-08-25';

  it('recebida é recebida, mesmo vencida', () => {
    expect(statusDaParcela({ recebido_em: '2026-08-20', vencimento: '2026-07-01' }, hoje))
      .toBe('recebido');
  });

  it('vencida sem baixa está atrasada', () => {
    expect(statusDaParcela({ recebido_em: null, vencimento: '2026-08-24' }, hoje)).toBe('atrasado');
  });

  it('vencendo hoje ainda está no prazo', () => {
    expect(statusDaParcela({ recebido_em: null, vencimento: hoje }, hoje)).toBe('previsto');
  });
});

describe('recebimento em pedaços', () => {
  // A parcela combinada em 3.000 que entrou em duas vezes: 1.000 e 800.
  const entrada = (id: string, data: string, valor: number, forma: Recebimento['forma'] = null): Recebimento => ({
    id, empresa_id: 'e', parcela_id: 'p', data, valor, forma, observacoes: null,
  });
  const parcela = (recebimentos: Recebimento[], valor = 3000): Parcela => ({
    id: 'p', empresa_id: 'e', receita_id: 'r', num: 1, descricao: null, valor,
    vencimento: '2026-09-10', recebido_em: null, forma: null, observacoes: null, recebimentos,
  });

  it('o recebido é a SOMA do histórico, e o que falta é a diferença', () => {
    const p = parcela([entrada('a', '2026-08-05', 1000), entrada('b', '2026-08-18', 800)]);
    expect(recebidoDaParcela(p)).toBe(1800);
    expect(faltaDaParcela(p)).toBe(1200);
    expect(quitada(p)).toBe(false);
  });

  it('fecha quando a soma alcança o combinado — e falta nunca fica negativo', () => {
    const p = parcela([entrada('a', '2026-08-05', 1000), entrada('b', '2026-09-01', 2500)]);
    expect(quitada(p)).toBe(true);
    expect(faltaDaParcela(p)).toBe(0);
  });

  it('sem histórico, a baixa antiga ainda vale por tudo', () => {
    // O formulário do faturamento grava `recebido_em` direto, sem histórico.
    const p: Parcela = { ...parcela([]), recebido_em: '2026-08-20' };
    expect(recebidoDaParcela(p)).toBe(3000);
    expect(quitada(p)).toBe(true);
  });

  it('o último pagamento é o de DATA mais recente, não o gravado por último', () => {
    // Lançado hoje, mas referente à semana passada: não vira o mais recente.
    const p = parcela([entrada('a', '2026-08-18', 800), entrada('b', '2026-08-05', 1000, 'pix')]);
    expect(ultimoRecebimento(p)?.id).toBe('a');
  });

  it('parcela pela metade e ainda no prazo é PARCIAL; vencida é atrasada', () => {
    const meio = parcela([entrada('a', '2026-08-05', 1000)]);
    expect(statusDaParcela(meio, '2026-08-25')).toBe('parcial');
    expect(statusDaParcela({ ...meio, vencimento: '2026-08-24' }, '2026-08-25')).toBe('atrasado');
  });

  it('o recebido do faturamento soma os pedaços — não só as parcelas fechadas', () => {
    const receita = {
      parcelas: [
        parcela([entrada('a', '2026-08-05', 1000)]),
        { ...parcela([entrada('b', '2026-08-06', 3000)]), id: 'p2' },
      ],
    };
    expect(recebidoDaReceita(receita)).toBe(4000);
  });
});

describe('dinheiro digitado', () => {
  it('entende o formato brasileiro', () => {
    expect(paraNumero('1.234,56')).toBe(1234.56);
    expect(paraNumero('R$ 1.234,56')).toBe(1234.56);
    expect(paraNumero('1234,56')).toBe(1234.56);
    expect(paraNumero('1234.56')).toBe(1234.56);
    expect(paraNumero('')).toBe(0);
  });
});

describe('custo parcelado', () => {
  const base = { periodicidade: 'parcelado' as const, valor: 110.39, ativo: true };

  it('a parcela É o peso mensal — não se divide nada', () => {
    expect(valorMensalDe(110.39, 'parcelado')).toBe(110.39);
  });

  it('no ano soma o que SAI, com teto de 12 parcelas', () => {
    expect(valorAnualDe(110.39, 'parcelado', 7)).toBeCloseTo(772.73, 2);
    // 24× não pode contar dois anos de desembolso como se fossem um
    expect(valorAnualDe(100, 'parcelado', 24)).toBe(1200);
  });

  it('guarda o total da compra à parte do que sai no ano', () => {
    expect(totalDoParcelamento(110.39, 7)).toBeCloseTo(772.73, 2);
  });

  it('acha a última parcela e quantas já venceram', () => {
    const p = parcelamentoDe({ ...base, parcelas: 7, primeira_parcela: '2026-08-25' }, '2026-10-10');
    expect(p!.ultima).toBe('2027-02-25');
    expect(p!.situacao).toBe('em_curso');
    expect(p!.pagas).toBe(2);          // agosto e setembro venceram; outubro ainda não
    expect(p!.valorTotal).toBeCloseTo(772.73, 2);
  });

  it('sai da despesa fixa quando termina', () => {
    const quitado = { ...base, parcelas: 7, primeira_parcela: '2025-10-25' };
    expect(parcelamentoDe(quitado, '2026-08-25')!.situacao).toBe('encerrado');
    expect(contaNoMes(quitado, '2026-08-25')).toBe(false);
  });

  it('não pesa antes de começar', () => {
    const futuro = { ...base, parcelas: 5, primeira_parcela: '2026-11-01' };
    expect(parcelamentoDe(futuro, '2026-08-25')!.situacao).toBe('a_comecar');
    expect(contaNoMes(futuro, '2026-08-25')).toBe(false);
  });

  it('pesa enquanto está em curso', () => {
    const emCurso = { ...base, parcelas: 7, primeira_parcela: '2026-06-10' };
    expect(contaNoMes(emCurso, '2026-08-25')).toBe(true);
  });

  it('custo que não é parcelado nunca é recortado por janela', () => {
    const mensal = {
      periodicidade: 'mensal' as const, valor: 800, ativo: true,
      parcelas: null, primeira_parcela: null,
    };
    expect(parcelamentoDe(mensal, '2026-08-25')).toBeNull();
    expect(contaNoMes(mensal, '2026-08-25')).toBe(true);
  });

  it('custo desativado não conta, parcelado ou não', () => {
    expect(contaNoMes({ ...base, parcelas: 7, primeira_parcela: '2026-06-10', ativo: false }, '2026-08-25'))
      .toBe(false);
  });
});

describe('linha do tempo do custo fixo', () => {
  const recorrente = {
    id: 'r', periodicidade: 'mensal' as const, valor: 1000, valor_mensal: 1000,
    parcelas: null, primeira_parcela: null, ativo: true,
  };
  const anual = {
    id: 'a', periodicidade: 'anual' as const, valor: 1200, valor_mensal: 100,
    parcelas: null, primeira_parcela: null, ativo: true,
  };
  const curso = {
    id: 'c', periodicidade: 'parcelado' as const, valor: 110.39, valor_mensal: 110.39,
    parcelas: 7, primeira_parcela: '2026-08-10', ativo: true,
  };

  it('recorrente pesa igual em todo mês (o anual entra amortizado)', () => {
    expect(custoNoMes(recorrente, '2026-01')).toBe(1000);
    expect(custoNoMes(recorrente, '2027-12')).toBe(1000);
    expect(custoNoMes(anual, '2026-03')).toBe(100);
  });

  it('a parcela só aparece nos meses em que vence', () => {
    expect(custoNoMes(curso, '2026-07')).toBe(0);        // antes da 1ª
    expect(custoNoMes(curso, '2026-08')).toBe(110.39);   // 1ª
    expect(custoNoMes(curso, '2027-02')).toBe(110.39);   // 7ª (última)
    expect(custoNoMes(curso, '2027-03')).toBe(0);        // acabou
  });

  it('sabe qual parcela cai em cada mês', () => {
    expect(parcelaNoMes(curso, '2026-08')).toBe(1);
    expect(parcelaNoMes(curso, '2026-11')).toBe(4);
    expect(parcelaNoMes(curso, '2027-02')).toBe(7);
    expect(parcelaNoMes(curso, '2027-03')).toBeNull();
    expect(parcelaNoMes(recorrente, '2026-08')).toBeNull();
  });

  it('custo desativado não entra em mês nenhum', () => {
    expect(custoNoMes({ ...curso, ativo: false }, '2026-08')).toBe(0);
  });

  it('o horizonte cobre da 1ª parcela à última, com um ano no mínimo', () => {
    const meses = horizonteDeMeses([recorrente, curso], '2026-08-25');
    expect(meses[0]).toBe('2026-08');
    expect(meses).toContain('2027-02');   // última parcela do curso
    expect(meses).toContain('2027-07');   // o mínimo de 12 meses à frente
    expect(meses.length).toBe(12);
  });

  it('o horizonte volta no tempo quando o parcelamento começou antes', () => {
    const antigo = { ...curso, primeira_parcela: '2026-03-10' };
    const meses = horizonteDeMeses([antigo], '2026-08-25');
    expect(meses[0]).toBe('2026-03');
    expect(meses[meses.length - 1]).toBe('2027-07');
  });

  it('rótulo do mês sai legível', () => {
    expect(rotuloMes('2026-08')).toBe('ago/2026');
    expect(rotuloMes('2027-01')).toBe('jan/2027');
  });
});

// ── Vigência ───────────────────────────────────────────────────────────────
//
// Antes, só o parcelado acabava. Um seguro de dois anos e um aluguel devolvido
// pesavam para sempre, porque ninguém lembra de desativar aquilo que parou de
// chegar. A janela conserta isso — sem mexer no rateio de quem está dentro dela.

describe('vigência do custo', () => {
  const seguro = {
    id: 's', periodicidade: 'semestral' as const, valor: 1200, valor_mensal: 200,
    parcelas: null, primeira_parcela: null, ativo: true,
  };

  it('sem datas a conta é perpétua — o comportamento de todo custo já cadastrado', () => {
    expect(janelaDe(seguro)).toEqual({ de: null, ate: null });
    expect(custoNoMes(seguro, '2020-01')).toBe(200);
    expect(custoNoMes(seguro, '2099-12')).toBe(200);
    expect(contaNoMes(seguro, '2026-08-25')).toBe(true);
  });

  it('antes do início não pesa', () => {
    const c = { ...seguro, inicio: '2026-03-10' };
    expect(custoNoMes(c, '2026-02')).toBe(0);
    expect(custoNoMes(c, '2026-03')).toBe(200);   // o mês do início já conta
    expect(contaNoMes(c, '2026-02-28')).toBe(false);
  });

  it('depois do fim para de pesar sozinho', () => {
    const c = { ...seguro, inicio: '2026-03-10', fim: '2028-02-20' };
    expect(custoNoMes(c, '2028-02')).toBe(200);   // o mês do fim ainda conta
    expect(custoNoMes(c, '2028-03')).toBe(0);
    expect(contaNoMes(c, '2028-03-01')).toBe(false);
  });

  it('a janela recorta, mas NÃO desfaz o rateio', () => {
    // Dentro da janela o anual continua entrando amortizado, como na planilha.
    const iptu = {
      id: 'i', periodicidade: 'anual' as const, valor: 1200, valor_mensal: 100,
      parcelas: null, primeira_parcela: null, ativo: true,
      inicio: '2026-01-01', fim: '2026-12-31',
    };
    expect(custoNoMes(iptu, '2026-07')).toBe(100);
    expect(custoNoMes(iptu, '2027-01')).toBe(0);
  });

  it('no parcelado a janela vem das parcelas — e o "fim" só encurta', () => {
    const forno = {
      id: 'f', periodicidade: 'parcelado' as const, valor: 890, valor_mensal: 890,
      parcelas: 10, primeira_parcela: '2026-05-10', ativo: true,
      // `inicio` continua sendo ignorado: quem diz quando o parcelamento começa
      // é a 1ª parcela, e duas fontes para a mesma data divergiriam no primeiro
      // reajuste.
      inicio: '2020-01-01',
    };
    expect(janelaDe(forno)).toEqual({ de: '2026-05', ate: '2027-02' });
    expect(custoNoMes(forno, '2026-08')).toBe(890);
    expect(custoNoMes(forno, '2027-03')).toBe(0);

    /*
      O `fim` passou a valer aqui porque é o que DESATIVAR grava — e desativar
      precisa poupar o passado. Com o interruptor `ativo` de antes, desligar o
      telefone de R$ 50 o apagava de todos os meses, inclusive daqueles em que
      ele foi pago de verdade.
    */
    const desativado = { ...forno, fim: '2026-08-31' };
    expect(janelaDe(desativado)).toEqual({ de: '2026-05', ate: '2026-08' });
    expect(custoNoMes(desativado, '2026-08')).toBe(890);   // o mês da desativação conta
    expect(custoNoMes(desativado, '2026-09')).toBe(0);     // os seguintes, não
    expect(custoNoMes(desativado, '2026-06')).toBe(890);   // e o passado fica intacto

    // Um `fim` depois da última parcela não estica nada.
    expect(janelaDe({ ...forno, fim: '2030-01-01' }).ate).toBe('2027-02');
  });

  it('a linha do tempo passa a cobrir a vigência, não só o parcelamento', () => {
    // Buffet sem parcelamento nenhum: antes o horizonte era sempre "hoje + 12".
    const c = { ...seguro, inicio: '2026-03-01', fim: '2028-02-29' };
    const meses = horizonteDeMeses([c], '2026-08-25');
    expect(meses[0]).toBe('2026-03');
    expect(meses[meses.length - 1]).toBe('2028-02');
  });

  it('a VIGÊNCIA vence a folha: valor lançado fora da janela não pesa', () => {
    /*
      O caminho real: o gestor puxa agosto com o aluguel dentro, e SÓ DEPOIS
      lembra de registrar que o contrato acabou em julho. A data preenchida
      depois tem de corrigir agosto sozinha — senão ela não serve para nada.

      Este é o caso que o `linha.valor ?? base` deixava passar: a folha
      sobrepunha a janela e a conta encerrada continuava somando.
    */
    const aluguel = {
      id: 'aluguel', periodicidade: 'mensal' as const, valor: 4500, valor_mensal: 4500,
      parcelas: null, primeira_parcela: null, ativo: true, varia: false, fim: '2026-07-31',
    };
    const l = montarLancamentos([{
      id: 'x', empresa_id: 'e', custo_id: 'aluguel',
      mes: '2026-08-01', valor: 4500, incluido: true, observacoes: null,
    }]);
    expect(custoNoMes(aluguel, '2026-08')).toBe(0);
    expect(valorDoMes(aluguel, '2026-08', l)).toBe(0);   // a folha NÃO manda aqui
    expect(despesaFixaDoMes([aluguel], '2026-08', l)).toBe(0);
    // Julho, dentro da janela, continua valendo o que a folha disser.
    expect(valorDoMes(aluguel, '2026-07', l)).toBe(4500);
  });

  it('a posição no ciclo se lê como "5/12"', () => {
    const forno = {
      periodicidade: 'parcelado' as const, parcelas: 10, primeira_parcela: '2026-05-10',
    };
    expect(posicaoNoCiclo(forno, '2026-08')).toBe('4/10');
    expect(posicaoNoCiclo(forno, '2027-03')).toBe('');   // depois da última

    // Nas outras frequências é o mês da vez dentro do rateio.
    const anual = { periodicidade: 'anual' as const, parcelas: null, primeira_parcela: null, inicio: '2026-01-15' };
    expect(posicaoNoCiclo(anual, '2026-08')).toBe('8/12');
    expect(posicaoNoCiclo(anual, '2027-02')).toBe('2/12');   // o ciclo recomeça

    const semestral = { periodicidade: 'semestral' as const, parcelas: null, primeira_parcela: null, inicio: '2026-03-01' };
    expect(posicaoNoCiclo(semestral, '2026-08')).toBe('6/6');

    // Sem início não dá para saber onde o ciclo começou — melhor vazio que um
    // chute com cara de fato. E o mensal não rateia nada.
    expect(posicaoNoCiclo({ periodicidade: 'anual', parcelas: null, primeira_parcela: null }, '2026-08')).toBe('');
    expect(posicaoNoCiclo({ periodicidade: 'mensal', parcelas: null, primeira_parcela: null, inicio: '2026-01-01' }, '2026-08')).toBe('');
  });

  it('a data se lê como o gestor escreve', () => {
    expect(dataBr('2026-03-15')).toBe('15/03/2026');
  });

  it('o rótulo da janela se lê sozinho', () => {
    expect(rotuloJanela({ de: '2026-01', ate: '2027-10' })).toBe('jan/2026 → out/2027');
    expect(rotuloJanela({ de: '2026-01', ate: null })).toBe('desde jan/2026');
    expect(rotuloJanela({ de: null, ate: '2027-10' })).toBe('até out/2027');
    expect(rotuloJanela({ de: null, ate: null })).toBe('');
  });
});

// ── O mês lançado ──────────────────────────────────────────────────────────
//
// A folha do mês é a parte do módulo que pode estragar o número mais caro do
// método. O ponto de equilíbrio é a despesa fixa DIVIDIDA pela margem de
// contribuição: com MC de 50%, todo real errado na despesa fixa vira dois reais
// de faturamento mínimo errado. Por isso o primeiro teste daqui não é sobre a
// funcionalidade nova — é a garantia de que, enquanto ninguém lançar mês nenhum,
// a conta continua sendo exatamente a de antes.

describe('a folha do mês', () => {
  const aluguel = {
    id: 'aluguel', periodicidade: 'mensal' as const, valor: 4500, valor_mensal: 4500,
    parcelas: null, primeira_parcela: null, ativo: true, varia: false,
  };
  const luz = {
    id: 'luz', periodicidade: 'mensal' as const, valor: 800, valor_mensal: 800,
    parcelas: null, primeira_parcela: null, ativo: true, varia: true,
  };
  const iptu = {
    id: 'iptu', periodicidade: 'anual' as const, valor: 1200, valor_mensal: 100,
    parcelas: null, primeira_parcela: null, ativo: true, varia: false,
  };
  const forno = {
    id: 'forno', periodicidade: 'parcelado' as const, valor: 890, valor_mensal: 890,
    parcelas: 10, primeira_parcela: '2026-05-10', ativo: true, varia: false,
  };
  const todos = [aluguel, luz, iptu, forno];

  const linha = (
    custo_id: string, mes: string, valor: number | null, incluido = true,
  ) => ({
    id: `${custo_id}-${mes}`, empresa_id: 'e', custo_id,
    mes: `${mes}-01`, valor, incluido, observacoes: null,
  });

  it('sem nada digitado, o total é a soma das contas ESTÁVEIS', () => {
    /*
      Mês em que ninguém tocou: as estáveis já estão preenchidas na tela pelo
      valor de referência, então contam; a luz está com o campo vazio, e por
      isso vale zero. O total fecha exatamente com o que se lê na coluna.
    */
    const semLuz = 4500 + 100 + 890;
    expect(despesaFixaDoMes(todos, '2026-08')).toBe(semLuz);
    expect(despesaFixaDoMes(todos, '2026-08', LANCAMENTOS_VAZIO)).toBe(semLuz);
    // A que varia é a única de fora — e é a única que aparece como pendência.
    expect(pendenciasDoMes(todos, '2026-08').map((c) => c.id)).toEqual(['luz']);
  });

  it('mês sem número herda o MÊS ANTERIOR, e só depois o cadastro', () => {
    /*
      A última conta que chegou é a melhor estimativa da próxima: a luz de
      agosto diz mais sobre setembro do que um valor de cadastro digitado uma
      vez, meses atrás. É também o número que a tela já mostra na coluna ao
      lado do campo — antes as duas leituras divergiam.

      UM passo atrás, não uma corrente: outubro não enxerga agosto.
    */
    const l = montarLancamentos([linha('aluguel', '2026-08', 7000)]);
    expect(valorDoMes(aluguel, '2026-09', l)).toBe(7000);   // herdou agosto
    expect(valorDoMes(aluguel, '2026-10', l)).toBe(4500);   // setembro vazio: cadastro
    expect(valorDoMes(aluguel, '2026-07', l)).toBe(4500);   // antes de agosto: cadastro

    // Conta TIRADA do mês não vira referência: alguém decidiu que ela não
    // existiu ali, e zero não é estimativa de nada.
    const semAluguel = montarLancamentos([linha('aluguel', '2026-08', null, false)]);
    expect(valorDoMes(aluguel, '2026-09', semAluguel)).toBe(4500);

    // A herança é das ESTÁVEIS. A que varia não herda no total: sem número
    // informado ela vale zero, e o mês passado dela é só o que a tela mostra
    // ao lado do campo, para comparar e repetir com um clique.
    const comLuz = montarLancamentos([linha('luz', '2026-08', 1340)]);
    expect(valorDoMes(luz, '2026-09', comLuz)).toBe(0);
  });

  it('linha com valor é a verdade daquele mês', () => {
    const l = montarLancamentos([linha('luz', '2026-08', 1340)]);
    expect(valorDoMes(luz, '2026-08', l)).toBe(1340);
  });

  it('a lista de meses nunca pula um mês', () => {
    /*
      Dá para chegar a dezembro pela seta, sem passar pelo botão de
      acrescentar. Antes o seletor punha dezembro na lista e deixava outubro e
      novembro de fora — a lista pulava, e não havia caminho de volta mês a
      mês. Agora ela se preenche entre o mais antigo e o mais novo.
    */
    const l = montarLancamentos([linha('luz', '2026-12', 900)]);
    const lista = mesesParaSeletor('2026-08-15', l);
    expect(lista[0]).toBe('2026-12');
    expect(lista).toContain('2026-11');
    expect(lista).toContain('2026-10');
    // E continua em ordem decrescente, sem buraco entre os extremos.
    const esperado = [...lista].sort((a, b) => b.localeCompare(a));
    expect(lista).toEqual(esperado);
    expect(new Set(lista).size).toBe(lista.length);
  });

  it('linha vazia GRAVADA vale zero — inclusive na conta estável', () => {
    /*
      Só existe linha vazia quando a borracha da tela foi usada: "este mês não
      teve aluguel". Devolver a referência ali faria o número reaparecer
      sozinho no lugar de onde acabou de ser apagado.

      Diferente de NÃO TER linha: aí a estável continua valendo a referência,
      que é o que ela custa até alguém dizer o contrário.
    */
    const apagado = montarLancamentos([linha('aluguel', '2026-08', null)]);
    expect(valorDoMes(aluguel, '2026-08', apagado)).toBe(0);
    expect(valorDoMes(aluguel, '2026-09', apagado)).toBe(4500);   // sem linha: referência
  });

  it('linha vazia não faz o mês contar como preenchido', () => {
    /*
      Campo aberto e apagado deixa uma linha com valor nulo. Ela não diz nada
      sobre o mês — e marcava o mês como lançado assim mesmo, o que fazia
      outubro aparecer como preenchido no seletor e perder o x de remover
      sem ter um único número dentro dele.
    */
    const soVazias = montarLancamentos([linha('luz', '2026-10', null)]);
    expect(mesAberto('2026-10', soVazias)).toBe(false);

    // Um valor, ou uma conta tirada de propósito, fazem o mês contar.
    expect(mesAberto('2026-10', montarLancamentos([linha('luz', '2026-10', 900)]))).toBe(true);
    expect(mesAberto('2026-10', montarLancamentos([linha('luz', '2026-10', null, false)]))).toBe(true);
  });

  it('conta que VARIA sem número vale zero — é o dia 5', () => {
    /*
      A fatura da luz ainda não chegou. Ela fica de fora do total até chegar,
      e o efeito é conhecido: no começo do mês a despesa fixa é menor do que
      vai ser, e o ponto de equilíbrio junto. É o preço de o total sempre
      fechar com o que está à vista na coluna.
    */
    const l = montarLancamentos([linha('luz', '2026-08', null), linha('aluguel', '2026-08', 4500)]);
    expect(valorDoMes(luz, '2026-08', l)).toBe(0);
    expect(despesaFixaDoMes(todos, '2026-08', l)).toBe(4500 + 0 + 100 + 890);
  });

  it('zero digitado é zero de verdade — e é diferente de não informado', () => {
    const l = montarLancamentos([linha('luz', '2026-08', 0)]);
    expect(valorDoMes(luz, '2026-08', l)).toBe(0);
  });

  it('conta tirada do mês vale zero, e só naquele mês', () => {
    const l = montarLancamentos([
      linha('luz', '2026-08', null, false),
      linha('aluguel', '2026-08', 4500),
    ]);
    expect(valorDoMes(luz, '2026-08', l)).toBe(0);
    expect(removidasDoMes(todos, '2026-08', l).map((c) => c.id)).toEqual(['luz']);
    // Em setembro ela não está tirada — está só sem número, o que dá no mesmo
    // total mas por outro motivo: aqui ela volta a ser pendência.
    expect(removidasDoMes(todos, '2026-09', l)).toEqual([]);
    expect(pendenciasDoMes(todos, '2026-09', l).map((c) => c.id)).toEqual(['luz']);
  });

  it('conta sem linha no mês vale a referência — não some do total', () => {
    /*
      Não há mais "abrir o mês": a folha existe sempre, e uma conta só ganha
      linha quando alguém digita algo nela. Enquanto isso ela vale a referência
      do cadastro — que é o que faz o total bater com a soma do que está à
      vista, mesmo num mês em que ninguém tocou em nada.
    */
    const l = montarLancamentos([linha('luz', '2026-08', 1340)]);
    expect(valorDoMes(aluguel, '2026-08', l)).toBe(4500);
    expect(valorDoMes(forno, '2026-08', l)).toBe(890);
    expect(despesaFixaDoMes(todos, '2026-08', l)).toBe(4500 + 1340 + 100 + 890);
  });

  it('a parcela entra na folha — mas quem diz em que meses ela existe é a janela', () => {
    /*
      Mudou quando o cadastro passou a lançar TUDO como parcelamento: a parcela
      precisou aceitar o valor do mês, senão a folha — a tela onde se digita a
      luz que veio em agosto — ficaria sem nenhuma conta para listar.

      O que NÃO mudou é quem decide em que meses ela existe: fora da janela do
      parcelamento vale zero, tenha linha lançada ou não.
    */
    const l = montarLancamentos([
      linha('luz', '2026-08', 1340),
      linha('forno', '2026-08', 940),    // a parcela veio com juros de atraso
    ]);
    expect(lancavel(forno)).toBe(true);
    expect(valorDoMes(forno, '2026-08', l)).toBe(940);   // 4ª de 10, corrigida
    expect(valorDoMes(forno, '2026-09', l)).toBe(940);   // herda a parcela corrigida
    expect(valorDoMes(forno, '2027-04', l)).toBe(0);     // depois da última
  });

  it('TODA conta ativa aceita o valor daquele mês', () => {
    /*
      Mudou quando a folha deixou de ter dois tipos de linha. Antes só o mensal
      era digitável e o resto entrava congelado; hoje qualquer conta ativa pode
      ter chegado diferente naquele mês, e o valor lançado vence a referência.

      Sem linha, nada muda: continua valendo o valor_mensal do cadastro.
    */
    const l = montarLancamentos([linha('iptu', '2026-08', 130)]);
    expect(lancavel(iptu)).toBe(true);
    expect(valorDoMes(iptu, '2026-08', l)).toBe(130);
    expect(valorDoMes(iptu, '2026-09', l)).toBe(130);   // setembro herda agosto
    expect(valorDoMes(iptu, '2026-07', l)).toBe(100);   // julho, o cadastro
  });

  it('custo desativado não entra na folha nem pesa', () => {
    const l = montarLancamentos([linha('luz', '2026-08', 1340)]);
    const desligada = { ...luz, ativo: false };
    expect(valorDoMes(desligada, '2026-08', l)).toBe(0);
    expect(lancavel(desligada)).toBe(false);
  });

  it('pendência é a conta que VARIA e ainda não teve o valor do mês informado', () => {
    /*
      Só a luz entra: é a única marcada como "muda todo mês". O aluguel não é
      pendência nenhuma — ele vem igual até alguém dizer o contrário, e cobrar
      confirmação dele viraria "faltam 27 contas" todo santo mês.
    */
    const l = montarLancamentos([
      linha('luz', '2026-08', null),
      linha('aluguel', '2026-08', 4500),
    ]);
    expect(pendenciasDoMes(todos, '2026-08', l).map((c) => c.id)).toEqual(['luz']);
    // Mês em que ninguém digitou nada: a luz continua faltando, porque o que
    // falta é o número da fatura — não a cerimônia de abrir o mês.
    expect(pendenciasDoMes(todos, '2026-09', l).map((c) => c.id)).toEqual(['luz']);
    // Digitada, deixa de faltar.
    const cheio = montarLancamentos([linha('luz', '2026-08', 1340)]);
    expect(pendenciasDoMes(todos, '2026-08', cheio)).toEqual([]);
    // Tirada do mês também não falta: alguém decidiu que ela não existe ali.
    const semLuz = montarLancamentos([linha('luz', '2026-08', null, false)]);
    expect(pendenciasDoMes(todos, '2026-08', semLuz)).toEqual([]);
  });

  it('o TOTAL é a soma do que está preenchido — em qualquer mês', () => {
    /*
      A regra que faz o total fechar com a coluna que a pessoa está lendo.

      Quem VARIA (água, luz, gás, cartão) só entra quando o número chega: até
      lá o campo está vazio na tela, e contar um palpite invisível fazia o
      cabeçalho dizer R$ 14.440 embaixo de uma coluna cheia de traços.

      Quem NÃO varia entra sempre, porque está sempre preenchida: aluguel,
      folha e a parcela do forno aparecem com o valor do mês passado (ou o do
      cadastro) mesmo sem ninguém digitar — para elas a referência é contrato,
      não palpite.

      O preço, conhecido e aceito: no começo do mês, antes de as faturas
      chegarem, a despesa fixa fica menor do que vai ser.
    */
    const l = montarLancamentos([linha('aluguel', '2026-08', 4500)]);

    // A luz varia e está sem número: zero, tanto no mês passado quanto no atual.
    expect(valorDoMes(luz, '2026-07', l)).toBe(0);
    expect(valorDoMes(luz, '2026-08', l)).toBe(0);
    expect(valorDoMes(luz, '2026-09', l)).toBe(0);

    // As estáveis contam sempre.
    expect(valorDoMes(aluguel, '2026-08', l)).toBe(4500);   // informado
    expect(valorDoMes(aluguel, '2026-09', l)).toBe(4500);   // herdou agosto
    expect(valorDoMes(aluguel, '2026-07', l)).toBe(4500);   // cadastro
    expect(valorDoMes(forno, '2026-08', l)).toBe(890);
    expect(valorDoMes(iptu, '2026-08', l)).toBe(100);

    expect(despesaFixaDoMes(todos, '2026-08', l)).toBe(4500 + 0 + 100 + 890);

    // Informada, a luz entra; apagada, sai de novo.
    const comLuz = montarLancamentos([linha('luz', '2026-08', 1340)]);
    expect(despesaFixaDoMes(todos, '2026-08', comLuz)).toBe(4500 + 1340 + 100 + 890);

    // Zero DIGITADO é diferente de vazio: ele é uma afirmação, e some da lista
    // do que falta.
    const zerada = montarLancamentos([linha('luz', '2026-08', 0)]);
    expect(valorDoMes(luz, '2026-08', zerada)).toBe(0);
    expect(pendenciasDoMes(todos, '2026-08', zerada)).toEqual([]);
  });

  it('a despesa fixa acompanha o mês lançado', () => {
    const l = montarLancamentos([
      linha('aluguel', '2026-08', 4500),
      linha('luz', '2026-08', 1340),      // R$ 540 acima da referência
    ]);
    expect(despesaFixaDoMes(todos, '2026-08', l)).toBe(4500 + 1340 + 100 + 890);
    // Em setembro o aluguel herda agosto (estável) e a luz sai do total até a
    // fatura de setembro chegar.
    expect(despesaFixaDoMes(todos, '2026-09', l)).toBe(4500 + 0 + 100 + 890);
  });

  it('a linha do tempo alcança os meses já lançados, mesmo sem parcelamento', () => {
    // O buffet comum não parcela nada. Sem os meses lançados no horizonte, a
    // tela abria no mês corrente e escondia justamente a variação que ela
    // existe para mostrar.
    const l = montarLancamentos([
      linha('luz', '2026-01', 600), linha('luz', '2026-07', 1400),
    ]);
    const meses = horizonteDeMeses([aluguel, luz], '2026-08-25', 11, l.abertos);
    expect(meses[0]).toBe('2026-01');
    expect(meses).toContain('2026-07');
    expect(meses[meses.length - 1]).toBe('2027-07');   // segue cobrindo um ano à frente
  });

  it('anda para o mês anterior, inclusive na virada do ano', () => {
    expect(mesAnterior('2026-08')).toBe('2026-07');
    expect(mesAnterior('2026-01')).toBe('2025-12');
  });

  it('o seletor oferece um ano para trás, o mês seguinte e todo mês já lançado', () => {
    const l = montarLancamentos([linha('luz', '2024-03', 700)]);
    const meses = mesesParaSeletor('2026-08-25', l);
    expect(meses[0]).toBe('2026-09');           // o mês seguinte, no topo
    expect(meses).toContain('2026-08');
    expect(meses).toContain('2025-08');
    expect(meses).toContain('2024-03');         // lançado fora da faixa: não some
    expect(meses[meses.length - 1]).toBe('2024-03');
  });
});

describe('faturamento: vencimentos até o evento', () => {
  it('espalha as parcelas entre o sinal e a festa, com a última NO dia', () => {
    // Sinal hoje, saldo até o evento: é a regra do método — cobrar antes.
    const v = vencimentosAteOEvento('2026-09-01', '2026-11-01', 3);
    expect(v[0]).toBe('2026-09-01');            // o sinal, hoje
    expect(v[v.length - 1]).toBe('2026-11-01'); // o resto, no dia da festa
    expect(v[1] > v[0] && v[2] > v[1]).toBe(true);
  });

  it('divide o intervalo por igual', () => {
    // 60 dias em 3 parcelas: dia 0, dia 30, dia 60.
    const v = vencimentosAteOEvento('2026-09-01', '2026-10-31', 3);
    expect(v).toEqual(['2026-09-01', '2026-10-01', '2026-10-31']);
  });

  it('à vista (1x) vence hoje, não na festa', () => {
    expect(vencimentosAteOEvento('2026-09-01', '2026-12-18', 1)).toEqual(['2026-09-01']);
  });

  it('evento já passado (ou sem data) vira carnê mensal para a frente', () => {
    // Cobrança de serviço já prestado: não existe "antes da festa".
    expect(vencimentosAteOEvento('2026-09-01', '2026-07-11', 3))
      .toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);
    expect(vencimentosAteOEvento('2026-09-01', null, 2))
      .toEqual(['2026-09-01', '2026-10-01']);
  });

  it('evento no mesmo dia da primeira cobrança não divide por zero', () => {
    expect(vencimentosAteOEvento('2026-09-01', '2026-09-01', 2))
      .toEqual(['2026-09-01', '2026-10-01']);
  });
});
