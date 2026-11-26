import { describe, expect, it } from 'vitest';
import {
  ADICIONAIS_DAS_PLANILHAS,
  BIBLIOTECA_DE_ADICIONAIS_INICIAL,
  bibliotecaDeAdicionaisSchema,
  comEscritaBrasileira,
  contaDoAdicional,
  GRUPOS_DE_ADICIONAIS,
  itemDoAdicionalSchema,
  servicoAdicionalSchema,
  temConta,
  valorPorConvidado,
  type ServicoAdicional,
} from './adicionais';
import { formatarDinheiro } from './numeros';
import { validar } from './validacao';

/** O adicional das planilhas pelo id (falha se não existir). */
const daPlanilha = (id: string): ServicoAdicional => {
  const adicional = ADICIONAIS_DAS_PLANILHAS.find((um) => um.id === id);
  if (!adicional) throw new Error(`Adicional ${id} não está nas planilhas`);
  return adicional;
};
const PADRAO = { grupo: '', descricao: '', inclui: [], pax: 100, itens: [], equipe: [], outros: [], margemPct: 0, comissaoPct: 0, impostoPct: 0 };

describe('banco de adicionais da proposta (pedido de 02/10/2026) — esquema', () => {
  it('guarda id, nome, grupo, descrição, o que inclui, a conta da planilha (pax, itens, equipe, outros, percentuais) e o valor fechado; o que faltar ganha o padrão', () => {
    const completo = {
      id: 'adicional-1',
      nome: 'Mesa de queijos',
      grupo: 'Ilhas',
      descricao: 'Queijos e embutidos da casa.',
      inclui: ['Brie', 'Gorgonzola'],
      pax: 80,
      itens: [{ categoria: 'Queijos', nome: 'Brie', und: 'G', porPax: 1, pesoUnitario: 20, precoUnitario: 90, custo: 144 }],
      equipe: [{ nome: 'Auxiliar', quantidade: 1, diarias: 1, valorDiaria: 200 }],
      outros: [{ nome: 'Louças', quantidade: 1, unitario: 8, porConvidado: true, grupoResumo: 'loucas' as const }],
      margemPct: 50,
      comissaoPct: 2,
      impostoPct: 0,
      porConvidado: 12.5,
    };
    expect(validar(servicoAdicionalSchema, completo)).toEqual({ ok: true, dados: completo });
    // Só o valor fechado: o resto fica vazio ou zero
    expect(validar(servicoAdicionalSchema, { id: 'adicional-2', nome: 'Carrinho de crepe', porConvidado: 0 })).toEqual({
      ok: true,
      dados: { id: 'adicional-2', nome: 'Carrinho de crepe', ...PADRAO, porConvidado: 0 },
    });
    // Sem o valor fechado e sem a conta: aceito (vale zero na conta)
    const semValor = validar(servicoAdicionalSchema, { id: 'adicional-3', nome: 'Ilha' });
    expect(semValor).toEqual({ ok: true, dados: { id: 'adicional-3', nome: 'Ilha', ...PADRAO } });
    expect(semValor.ok && 'porConvidado' in semValor.dados).toBe(false);
    // Os itens, a equipe e os outros valores também ganham os padrões
    expect(validar(itemDoAdicionalSchema, { nome: 'Massa de crepe', porPax: 2.5, custo: 132 })).toEqual({
      ok: true,
      dados: { categoria: '', nome: 'Massa de crepe', und: 'G', porPax: 2.5, pesoUnitario: 0, precoUnitario: 0, custo: 132 },
    });
    expect(
      validar(servicoAdicionalSchema, {
        id: 'adicional-4',
        nome: 'Estação',
        equipe: [{ nome: 'Chef', quantidade: 1, valorDiaria: 400 }],
        outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false }],
      }),
    ).toEqual({
      ok: true,
      dados: {
        id: 'adicional-4',
        nome: 'Estação',
        ...PADRAO,
        equipe: [{ nome: 'Chef', quantidade: 1, diarias: 1, valorDiaria: 400 }],
        outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false, grupoResumo: 'cmv' }],
      },
    });
    expect(validar(bibliotecaDeAdicionaisSchema, { adicionais: [] })).toEqual({ ok: true, dados: { adicionais: [] } });
  });

  it('recusa nome ou id vazios, valor fechado negativo ou em texto, pax zero, item sem nome ou com custo negativo, outro valor sem "por convidado" ou com grupo desconhecido, e lista fora do esquema', () => {
    const base = { id: 'adicional-1', nome: 'Mesa de queijos' };
    expect(validar(servicoAdicionalSchema, { ...base, nome: '' })).toEqual({ ok: false, erro: 'nome: não pode ficar vazio' });
    expect(validar(servicoAdicionalSchema, { ...base, id: '' })).toEqual({ ok: false, erro: 'id: não pode ficar vazio' });
    expect(validar(servicoAdicionalSchema, { ...base, porConvidado: -1 })).toEqual({ ok: false, erro: 'porConvidado: precisa ser maior ou igual a 0' });
    expect(validar(servicoAdicionalSchema, { ...base, porConvidado: '12,50' })).toEqual({ ok: false, erro: 'porConvidado: esperava número' });
    expect(validar(servicoAdicionalSchema, { ...base, pax: 0 })).toEqual({ ok: false, erro: 'pax: precisa ser maior que 0' });
    expect(validar(servicoAdicionalSchema, { ...base, inclui: 'Brie' })).toEqual({ ok: false, erro: 'inclui: esperava lista' });
    expect(validar(servicoAdicionalSchema, { ...base, grupo: 5 })).toEqual({ ok: false, erro: 'grupo: esperava texto' });
    expect(validar(servicoAdicionalSchema, { ...base, itens: [{ porPax: 1, custo: 10 }] })).toEqual({ ok: false, erro: 'itens.0.nome: campo obrigatório' });
    expect(validar(servicoAdicionalSchema, { ...base, itens: [{ nome: 'Brie', porPax: 1, custo: -10 }] })).toEqual({ ok: false, erro: 'itens.0.custo: precisa ser maior ou igual a 0' });
    expect(validar(servicoAdicionalSchema, { ...base, equipe: [{ nome: 'Chef', quantidade: 1 }] })).toEqual({ ok: false, erro: 'equipe.0.valorDiaria: campo obrigatório' });
    expect(validar(servicoAdicionalSchema, { ...base, outros: [{ nome: 'Frete', quantidade: 1, unitario: 300 }] })).toEqual({ ok: false, erro: 'outros.0.porConvidado: campo obrigatório' });
    expect(validar(servicoAdicionalSchema, { ...base, outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false, grupoResumo: 'extra' }] })).toEqual({
      ok: false,
      erro: 'outros.0.grupoResumo: valor inválido (use cmv, loucas, frete, decoracao)',
    });
    expect(validar(bibliotecaDeAdicionaisSchema, { adicionais: [{ ...base, nome: '' }] })).toEqual({ ok: false, erro: 'adicionais.0.nome: não pode ficar vazio' });
    expect(validar(bibliotecaDeAdicionaisSchema, { adicionais: 'nenhum' })).toEqual({ ok: false, erro: 'adicionais: esperava lista' });
    expect(validar(bibliotecaDeAdicionaisSchema, {})).toEqual({ ok: false, erro: 'adicionais: campo obrigatório' });
  });

  it('temConta: o adicional tem a conta da planilha quando tem itens, equipe ou outros valores; só com o valor fechado, não', () => {
    const fechado: ServicoAdicional = { id: 'a', nome: 'Ilha', ...PADRAO, porConvidado: 10 };
    expect(temConta(fechado)).toBe(false);
    expect(temConta({ ...fechado, itens: [{ categoria: '', nome: 'Brie', und: 'G', porPax: 1, pesoUnitario: 0, precoUnitario: 0, custo: 10 }] })).toBe(true);
    expect(temConta({ ...fechado, equipe: [{ nome: 'Chef', quantidade: 1, diarias: 1, valorDiaria: 400 }] })).toBe(true);
    expect(temConta({ ...fechado, outros: [{ nome: 'Frete', quantidade: 1, unitario: 300, porConvidado: false, grupoResumo: 'frete' }] })).toBe(true);
  });
});

describe('banco de adicionais — os das planilhas da Regra 3 (05/10/2026)', () => {
  it('são 21: as 9 Estações Gastronômicas, os 9 Carrinhos Gourmet e as 3 Ilhas, todos com a conta da planilha (as ilhas desde 06/10/2026); ids únicos e todos no esquema', () => {
    expect([...GRUPOS_DE_ADICIONAIS]).toEqual(['Estações Gastronômicas', 'Carrinhos Gourmet', 'Ilhas']);
    expect(ADICIONAIS_DAS_PLANILHAS.map((adicional) => adicional.id)).toEqual([
      'estacao-ceviche',
      'estacao-charcutaria-artesanal',
      'estacao-crepe-1',
      'estacao-crepe-2',
      'estacao-crudos',
      'estacao-jamon-serrano',
      'estacao-massas-risotos',
      'estacao-paella',
      'estacao-panini',
      'carrinho-cascata',
      'carrinho-churros',
      'carrinho-crepe-1',
      'carrinho-crepe',
      'carrinho-hamburguer',
      'carrinho-mexicano',
      'carrinho-pizza',
      'carrinho-poke',
      'carrinho-tarteletes',
      'ilha-sobremesas',
      'ilha-gastronomica',
      'ilha-massas',
    ]);
    expect(ADICIONAIS_DAS_PLANILHAS.map((adicional) => adicional.grupo)).toEqual([
      ...Array<string>(9).fill('Estações Gastronômicas'),
      ...Array<string>(9).fill('Carrinhos Gourmet'),
      ...Array<string>(3).fill('Ilhas'),
    ]);
    expect(new Set(ADICIONAIS_DAS_PLANILHAS.map((adicional) => adicional.id)).size).toBe(21);
    expect(daPlanilha('estacao-paella').nome).toBe('Paella espanhola');
    expect(daPlanilha('carrinho-crepe').nome).toBe('Crepe II');
    for (const adicional of ADICIONAIS_DAS_PLANILHAS) {
      expect(validar(servicoAdicionalSchema, adicional)).toEqual({ ok: true, dados: adicional });
      expect(GRUPOS_DE_ADICIONAIS).toContain(adicional.grupo);
      expect(adicional.pax).toBe(100);
      // Todos vieram das planilhas: itens com custo, equipe, outros valores e percentuais; nenhum tem valor fechado
      expect(temConta(adicional), adicional.id).toBe(true);
      expect(adicional.itens.length, adicional.id).toBeGreaterThan(0);
      expect(adicional.equipe.length, adicional.id).toBeGreaterThan(0);
      expect(adicional.outros.length, adicional.id).toBeGreaterThan(0);
      expect(adicional.margemPct, adicional.id).toBeGreaterThan(0);
      expect(adicional.porConvidado, adicional.id).toBeUndefined();
      for (const item of adicional.itens) expect(item.porPax, `${adicional.id}: ${item.nome}`).toBeGreaterThan(0);
      if (adicional.grupo === 'Ilhas') {
        // As ilhas continuam com a lista do que incluem (a última linha é a equipe) e a margem de 50% das planilhas delas
        expect(adicional.inclui.length).toBeGreaterThan(0);
        expect(adicional.inclui[adicional.inclui.length - 1]).toMatch(/^Equipe: /);
        expect(adicional).toMatchObject({ margemPct: 50, comissaoPct: 0, impostoPct: 0 });
      }
    }
    // As três ilhas, com o valor por convidado da conta a 100 convidados igual ao dos PDFs (até 1 centavo)
    expect(
      ADICIONAIS_DAS_PLANILHAS.filter((adicional) => adicional.grupo === 'Ilhas').map(({ id, nome }, i, ilhas) => ({ id, nome, porConvidado: Math.round(valorPorConvidado(ilhas[i], 100) * 100) / 100 })),
    ).toEqual([
      { id: 'ilha-sobremesas', nome: 'Ilha de sobremesas e mesa de café', porConvidado: 105.97 },
      { id: 'ilha-gastronomica', nome: 'Ilha gastronômica (300 g)', porConvidado: 118.85 },
      { id: 'ilha-massas', nome: 'Ilha de massas', porConvidado: 94.72 },
    ]);
    // As estações levam a descrição da planilha (a mesma nas nove); os carrinhos e as ilhas, nenhuma
    expect(ADICIONAIS_DAS_PLANILHAS.filter((adicional) => adicional.descricao !== '').map((adicional) => adicional.grupo)).toEqual(Array<string>(9).fill('Estações Gastronômicas'));
    expect(daPlanilha('estacao-paella').descricao).toBe('Estação interativa: preparo do chef realizado na frente dos clientes.');
  });

  it('o banco inicial (de quem ainda não mexeu nele) é formado pelos das planilhas e passa no esquema', () => {
    expect(BIBLIOTECA_DE_ADICIONAIS_INICIAL).toEqual({ adicionais: ADICIONAIS_DAS_PLANILHAS });
    expect(validar(bibliotecaDeAdicionaisSchema, BIBLIOTECA_DE_ADICIONAIS_INICIAL)).toEqual({ ok: true, dados: BIBLIOTECA_DE_ADICIONAIS_INICIAL });
    // A lista inicial é uma cópia: mexer nela não muda a lista das planilhas
    expect(BIBLIOTECA_DE_ADICIONAIS_INICIAL.adicionais).not.toBe(ADICIONAIS_DAS_PLANILHAS);
  });
});

describe('contaDoAdicional — a conta igual à planilha', () => {
  /** O "valor por convidado" de cada planilha, para 100 convidados. */
  const VALORES_DAS_PLANILHAS: Record<string, number> = {
    'estacao-paella': 41.98,
    'estacao-ceviche': 35.34,
    'estacao-charcutaria-artesanal': 52.95,
    'estacao-crepe-1': 43.26,
    'estacao-crepe-2': 56.37,
    'estacao-crudos': 41.62,
    'estacao-jamon-serrano': 58.0,
    'estacao-massas-risotos': 60.85,
    'estacao-panini': 44.82,
    'carrinho-cascata': 97.55,
    'carrinho-churros': 85.74,
    'carrinho-crepe-1': 105.92,
    'carrinho-crepe': 122.89,
    'carrinho-hamburguer': 88.45,
    'carrinho-mexicano': 132.88,
    'carrinho-pizza': 116.49,
    'carrinho-poke': 119.23,
    'carrinho-tarteletes': 90.69,
    'ilha-sobremesas': 105.97,
    'ilha-gastronomica': 118.85,
    'ilha-massas': 94.72,
  };

  it('reproduz o valor por convidado das 21 planilhas a 100 convidados (até 1 centavo)', () => {
    expect(Object.keys(VALORES_DAS_PLANILHAS)).toHaveLength(21);
    for (const [id, esperado] of Object.entries(VALORES_DAS_PLANILHAS)) {
      const conta = contaDoAdicional(daPlanilha(id), 100);
      expect(conta.convidados).toBe(100);
      expect(Math.abs(conta.porConvidado - esperado), `${id}: ${conta.porConvidado} ≠ ${esperado}`).toBeLessThanOrEqual(0.01);
      expect(conta.total).toBeCloseTo(conta.porConvidado * 100, 8);
      expect(valorPorConvidado(daPlanilha(id), 100)).toBe(conta.porConvidado);
    }
    expect(formatarDinheiro(valorPorConvidado(daPlanilha('estacao-paella'), 100))).toBe(formatarDinheiro(41.98));
    expect(formatarDinheiro(valorPorConvidado(daPlanilha('carrinho-crepe'), 100))).toBe(formatarDinheiro(122.89));
  });

  it('a Paella, linha a linha: alimentos (a soma dos custos), equipe por evento, outros valores por convidado, margem de 40% sem comissão nem imposto', () => {
    const paella = daPlanilha('estacao-paella');
    expect(paella).toMatchObject({ pax: 100, margemPct: 40, comissaoPct: 0, impostoPct: 0 });
    expect(paella.equipe).toEqual([
      { nome: 'Chef', quantidade: 1, diarias: 1, valorDiaria: 400 },
      { nome: 'Auxiliar', quantidade: 1, diarias: 1, valorDiaria: 240 },
    ]);
    expect(paella.outros.map((linha) => [linha.nome, linha.unitario, linha.porConvidado])).toEqual([
      ['Louças e materiais', 8, true],
      ['Quebras', 1, true],
      ['Descartáveis e limpeza', 0.5, true],
      ['Decoração', 1, true],
    ]);
    const conta = contaDoAdicional(paella, 100);
    const custos = paella.itens.reduce((soma, item) => soma + item.custo, 0);
    expect(paella.itens).toHaveLength(9);
    expect(conta.alimentos).toBeCloseTo(custos, 8);
    expect(conta.alimentos).toBeCloseTo(829.01, 2);
    expect(conta.equipe).toBe(640);
    expect(conta.outros).toBe(1050);
    expect(conta.subtotal).toBeCloseTo(829.01 + 640 + 1050, 2);
    expect(conta.comMargem).toBeCloseTo(conta.subtotal / 0.6, 8);
    expect(conta.comComissao).toBe(conta.comMargem);
    expect(conta.total).toBe(conta.comComissao);
    expect(conta.total).toBeCloseTo(4198.35, 2);
    expect(conta.porConvidado).toBeCloseTo(41.98, 2);
  });

  it('o Crepe II do carrinho, linha a linha: margem 50%, comissão 4% e imposto 8%, cada um dividindo o anterior; outros valores por convidado e por evento', () => {
    const crepe = daPlanilha('carrinho-crepe');
    expect(crepe).toMatchObject({ pax: 100, margemPct: 50, comissaoPct: 4, impostoPct: 8 });
    expect(crepe.equipe).toEqual([
      { nome: 'Crepeiro', quantidade: 1, diarias: 1, valorDiaria: 400 },
      { nome: 'Auxiliar', quantidade: 2, diarias: 1, valorDiaria: 240 },
    ]);
    const porEvento = crepe.outros.filter((linha) => !linha.porConvidado);
    expect(porEvento.map((linha) => linha.unitario)).toEqual([1800, 5]);
    const conta = contaDoAdicional(crepe, 100);
    expect(conta.alimentos).toBeCloseTo(crepe.itens.reduce((soma, item) => soma + item.custo, 0), 8);
    expect(conta.alimentos).toBeCloseTo(1692.0, 2);
    expect(conta.equipe).toBe(880);
    // 100 × (8 + 1 + 0,5 + 1) por convidado + 1.800 + 5 por evento
    expect(conta.outros).toBe(1050 + 1805);
    expect(conta.subtotal).toBeCloseTo(1692.0 + 880 + 2855, 2);
    expect(conta.comMargem).toBeCloseTo(conta.subtotal / 0.5, 8);
    expect(conta.comComissao).toBeCloseTo(conta.comMargem / 0.96, 8);
    expect(conta.total).toBeCloseTo(conta.comComissao / 0.92, 8);
    expect(conta.total).toBeCloseTo(12289.41, 2);
    expect(conta.porConvidado).toBeCloseTo(122.89, 2);
  });

  it('com 50 ou 200 convidados a conta muda: a equipe é fixa, os alimentos e os outros valores por convidado são proporcionais; sem convidados, vale os pax da planilha', () => {
    const paella = daPlanilha('estacao-paella');
    const cem = contaDoAdicional(paella, 100);
    const cinquenta = contaDoAdicional(paella, 50);
    const duzentos = contaDoAdicional(paella, 200);
    expect(cinquenta.convidados).toBe(50);
    expect(duzentos.convidados).toBe(200);
    expect(cinquenta.alimentos).toBeCloseTo(cem.alimentos / 2, 8);
    expect(duzentos.alimentos).toBeCloseTo(cem.alimentos * 2, 8);
    expect(cinquenta.equipe).toBe(640);
    expect(duzentos.equipe).toBe(640);
    expect(cinquenta.outros).toBe(525);
    expect(duzentos.outros).toBe(2100);
    expect(cinquenta.subtotal).toBeCloseTo(cinquenta.alimentos + 640 + 525, 8);
    expect(cinquenta.total).toBeCloseTo(cinquenta.subtotal / 0.6, 8);
    expect(cinquenta.porConvidado).toBeCloseTo(cinquenta.total / 50, 8);
    // Com menos convidados a equipe pesa mais: o por convidado sobe; com mais, desce
    expect(cinquenta.porConvidado).toBeCloseTo(52.65, 2);
    expect(duzentos.porConvidado).toBeCloseTo(36.65, 2);
    expect(valorPorConvidado(paella, 50)).toBeGreaterThan(valorPorConvidado(paella, 100));
    expect(valorPorConvidado(paella, 200)).toBeLessThan(valorPorConvidado(paella, 100));
    // No Crepe II, o frete e os extras por evento também ficam fixos
    const crepe = daPlanilha('carrinho-crepe');
    expect(contaDoAdicional(crepe, 50).outros).toBe(50 * 10.5 + 1805);
    expect(contaDoAdicional(crepe, 200).outros).toBe(200 * 10.5 + 1805);
    // Sem o número de convidados (0), a conta é para os pax da planilha
    expect(contaDoAdicional(paella, 0)).toEqual(cem);
    expect(valorPorConvidado(paella, 0)).toBe(cem.porConvidado);
  });

  it('as três ilhas, linha a linha (06/10/2026): a conta completa das planilhas delas, com margem de 50% e os totais dos PDFs', () => {
    // Ilha de sobremesas e mesa de café: subtotal 5.298,33 e total 10.596,66
    const sobremesas = contaDoAdicional(daPlanilha('ilha-sobremesas'), 100);
    expect(sobremesas.equipe).toBe(880);
    expect(sobremesas.outros).toBe(1700);
    expect(sobremesas.alimentos).toBeCloseTo(2718.33, 2);
    expect(sobremesas.subtotal).toBeCloseTo(5298.33, 2);
    expect(sobremesas.comMargem).toBeCloseTo(sobremesas.subtotal / 0.5, 8);
    expect(sobremesas.total).toBeCloseTo(10596.66, 2);
    expect(sobremesas.porConvidado).toBeCloseTo(105.97, 2);
    // Ilha Gastronômica: subtotal ≈ 5.942,70 e total ≈ 11.885,41 (centavos de diferença pelo arredondamento da planilha)
    const gastronomica = contaDoAdicional(daPlanilha('ilha-gastronomica'), 100);
    expect(Math.abs(gastronomica.subtotal - 5942.7)).toBeLessThanOrEqual(0.05);
    expect(Math.abs(gastronomica.total - 11885.41)).toBeLessThanOrEqual(0.1);
    expect(gastronomica.porConvidado).toBeCloseTo(118.85, 2);
    // Ilha de massas: subtotal 4.736,05 e total 9.472,10, com dois valores extras da planilha por evento (louças 1.800 e decoração 5)
    const massas = daPlanilha('ilha-massas');
    expect(massas.outros.filter((linha) => !linha.porConvidado).map((linha) => [linha.nome, linha.unitario])).toEqual([
      ['Louças e materiais (valor extra da planilha)', 1800],
      ['Decoração (valor extra da planilha)', 5],
    ]);
    const daMassas = contaDoAdicional(massas, 100);
    expect(daMassas.subtotal).toBeCloseTo(4736.05, 2);
    expect(daMassas.total).toBeCloseTo(9472.1, 2);
    expect(daMassas.porConvidado).toBeCloseTo(94.72, 2);
    // Como nos outros: com menos convidados a equipe e os extras por evento pesam mais
    expect(valorPorConvidado(massas, 50)).toBeGreaterThan(valorPorConvidado(massas, 100));
  });

  it('o adicional de valor fechado (criado pela equipe, sem a conta): o valor por convidado é o guardado, o total é ele vezes os convidados, e a conta fica zerada', () => {
    const mesa: ServicoAdicional = { id: 'adicional-mesa', nome: 'Mesa de queijos', ...PADRAO, grupo: 'Mesas', inclui: ['Queijos: brie e gouda', 'Equipe: 1 auxiliar'], margemPct: 50, porConvidado: 105.97 };
    expect(temConta(mesa)).toBe(false);
    expect(contaDoAdicional(mesa, 100)).toEqual({
      convidados: 100,
      alimentos: 0,
      equipe: 0,
      outros: 0,
      subtotal: 10597,
      comMargem: 10597,
      comComissao: 10597,
      total: 10597,
      porConvidado: 105.97,
    });
    expect(contaDoAdicional(mesa, 50)).toMatchObject({ convidados: 50, total: 5298.5, porConvidado: 105.97 });
    // Sem convidados, os pax guardados; o percentual guardado não entra (o valor já é o final)
    expect(contaDoAdicional(mesa, 0)).toMatchObject({ convidados: 100, total: 10597, porConvidado: 105.97 });
    expect(valorPorConvidado(mesa, 250)).toBe(105.97);
    // Sem o valor fechado nem a conta, vale zero
    const vazio: ServicoAdicional = { id: 'a', nome: 'Novo', ...PADRAO };
    expect(contaDoAdicional(vazio, 100)).toMatchObject({ convidados: 100, total: 0, porConvidado: 0 });
    expect(valorPorConvidado(vazio, 100)).toBe(0);
  });

  it('percentuais de 100% ou mais não dividem por zero: aquele passo fica sem efeito', () => {
    const paella = daPlanilha('estacao-paella');
    const semMargem = contaDoAdicional({ ...paella, margemPct: 100 }, 100);
    expect(semMargem.comMargem).toBe(semMargem.subtotal);
    expect(semMargem.total).toBe(semMargem.subtotal);
    expect(contaDoAdicional({ ...paella, margemPct: 0 }, 100).total).toBeCloseTo(semMargem.subtotal, 8);
  });
});

describe('comEscritaBrasileira — a escrita brasileira nos textos do adicional (pedido da dona de 26/10/2026)', () => {
  const ESCRITO_EM_MAIUSCULAS: ServicoAdicional = {
    id: 'adicional-x',
    nome: 'Estação De Lascas De Parmesão Com Mel',
    grupo: 'Estações Gastronômicas',
    descricao: 'Estação Interativa: preparo do Chef na frente dos Clientes.',
    inclui: ['Queijos: Brie, Gorgonzola e Gouda', 'Equipe: 1 Auxiliar'],
    pax: 100,
    itens: [
      { categoria: 'Bases De Proteína', nome: 'Presunto Parma', und: 'G', porPax: 1, pesoUnitario: 10, precoUnitario: 50, custo: 50 },
      { categoria: 'Toppings', nome: 'CALDA DE CHOCOLATE', und: 'ML', porPax: 1, pesoUnitario: 15, precoUnitario: 53.33, custo: 79.995 },
    ],
    equipe: [{ nome: 'CHEF', quantidade: 1, diarias: 1, valorDiaria: 400 }],
    outros: [{ nome: 'Louças E Materiais', quantidade: 1, unitario: 8, porConvidado: true, grupoResumo: 'loucas' }],
    margemPct: 40,
    comissaoPct: 4,
    impostoPct: 8,
  };

  it('normaliza o nome, as linhas do que inclui, a categoria e o nome dos itens, a equipe e os outros valores; a descrição, o grupo, os números e a unidade ficam como estão', () => {
    const normalizado = comEscritaBrasileira(ESCRITO_EM_MAIUSCULAS);
    expect(normalizado).toEqual({
      ...ESCRITO_EM_MAIUSCULAS,
      nome: 'Estação de lascas de parmesão com mel',
      inclui: ['Queijos: brie, gorgonzola e gouda', 'Equipe: 1 auxiliar'],
      itens: [
        { ...ESCRITO_EM_MAIUSCULAS.itens[0], categoria: 'Bases de proteína', nome: 'Presunto parma' },
        { ...ESCRITO_EM_MAIUSCULAS.itens[1], categoria: 'Toppings', nome: 'Calda de chocolate' },
      ],
      equipe: [{ nome: 'Chef', quantidade: 1, diarias: 1, valorDiaria: 400 }],
      outros: [{ nome: 'Louças e materiais', quantidade: 1, unitario: 8, porConvidado: true, grupoResumo: 'loucas' }],
    });
    expect(normalizado.descricao).toBe('Estação Interativa: preparo do Chef na frente dos Clientes.');
    expect(normalizado.grupo).toBe('Estações Gastronômicas');
    expect(normalizado.itens[1].und).toBe('ML');
    // Não mexe no adicional recebido
    expect(ESCRITO_EM_MAIUSCULAS.nome).toBe('Estação De Lascas De Parmesão Com Mel');
    expect(ESCRITO_EM_MAIUSCULAS.itens[0].nome).toBe('Presunto Parma');
  });

  it('o numeral romano curto fica em maiúsculas ("Crepe II"); aplicar de novo não muda nada', () => {
    const crepe = comEscritaBrasileira({ ...ESCRITO_EM_MAIUSCULAS, nome: 'CREPE II', inclui: ['Doces: Nutella e Banana'] });
    expect(crepe.nome).toBe('Crepe II');
    expect(crepe.inclui).toEqual(['Doces: nutella e banana']);
    expect(comEscritaBrasileira(crepe)).toEqual(crepe);
  });

  it('os 21 das planilhas já vêm normalizados: a Paella é "Paella espanhola", as ilhas em minúsculas, e os itens e as categorias também; a conta não muda com a escrita', () => {
    expect(daPlanilha('estacao-paella').nome).toBe('Paella espanhola');
    expect(daPlanilha('estacao-paella').itens[1].nome).toBe('Paella espanhola: lulas');
    expect(daPlanilha('estacao-ceviche').nome).toBe('Estação de ceviche');
    expect(daPlanilha('carrinho-crepe').nome).toBe('Crepe II');
    expect(daPlanilha('ilha-sobremesas').itens[0].categoria).toBe('Sobremesas individuais');
    expect(daPlanilha('estacao-panini').itens[1].categoria).toBe('Bases de proteína');
    for (const adicional of ADICIONAIS_DAS_PLANILHAS) {
      expect(comEscritaBrasileira(adicional), adicional.id).toEqual(adicional);
      expect(contaDoAdicional(comEscritaBrasileira(adicional), 100).porConvidado).toBe(contaDoAdicional(adicional, 100).porConvidado);
    }
  });
});
