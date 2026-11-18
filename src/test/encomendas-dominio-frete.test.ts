import { describe, expect, it } from 'vitest';
import {
  chaveDoEnderecoDoFrete,
  configuracaoDoFreteLida,
  configuracaoDoFreteParaGuardar,
  enderecoCompletoParaOFrete,
  errosDaConfiguracaoDoFrete,
  REGRA_PADRAO_DO_FRETE,
  regraDoPedido,
  textoDoFrete,
  textoParaOMapa,
  valorDoFrete,
  valorQueEntraNoTotal,
  type RegraDoFrete,
} from '@/encomendas/dominio/frete';
import { totais, type ItemDoPedido } from '@/encomendas/dominio/pedidos';

const MOTO: RegraDoFrete = { ...regraDoPedido(REGRA_PADRAO_DO_FRETE), veiculo: 'moto' };
const valor = (km: number, r: RegraDoFrete = MOTO) => {
  const conta = valorDoFrete(km, r);
  return conta.dentro ? conta.valor : null;
};

describe('a conta do frete (só a ida)', () => {
  it('a taxa de saída cobre os primeiros km; depois, o valor por km adicional', () => {
    expect(valor(0)).toBe(12);
    expect(valor(4)).toBe(12); // dentro dos 4 km incluídos
    expect(valor(10)).toBe(24); // 12 + 6 × 2
  });

  it('arredonda para cima ao múltiplo escolhido; com 0, só os centavos', () => {
    // 12 + 0,3 × 2 = 12,60 → 13,00 no múltiplo de 0,50
    expect(valorDoFrete(4.3, { ...MOTO, arredondarPara: 0.5 })).toEqual({ dentro: true, valor: 13 });
    expect(valorDoFrete(4.3, { ...MOTO, arredondarPara: 0 })).toEqual({ dentro: true, valor: 12.6 });
    expect(valorDoFrete(4.25, { ...MOTO, arredondarPara: 1 })).toEqual({ dentro: true, valor: 13 });
    // valor que já é múltiplo não sobe
    expect(valorDoFrete(5, { ...MOTO, arredondarPara: 0.5 })).toEqual({ dentro: true, valor: 14 });
  });

  it('o valor mínimo vale quando a conta dá menos', () => {
    const r = { ...MOTO, taxaDeSaida: 5, valorMinimo: 15 };
    expect(valor(1, r)).toBe(15);
    expect(valor(10, r)).toBe(17); // 5 + 6 × 2
    expect(valor(1, { ...r, valorMinimo: null })).toBe(5);
  });

  it('acima do limite de distância não calcula; sem limite, calcula qualquer distância', () => {
    expect(valorDoFrete(30, MOTO).dentro).toBe(true);
    expect(valorDoFrete(30.1, MOTO)).toEqual({ dentro: false });
    expect(valor(80, { ...MOTO, limiteKm: null })).toBe(164);
  });

  it('o carro multiplica a conta, antes do mínimo e do arredondamento', () => {
    const carro = { ...MOTO, veiculo: 'carro' as const, multiplicadorDoCarro: 1.3 };
    expect(valor(4, carro)).toBe(16); // 12 × 1,3 = 15,60 → 16,00
    expect(valor(10, carro)).toBe(31.5); // 24 × 1,3 = 31,20 → 31,50
  });

  it('os valores de fábrica: R$ 12,00 até 4 km, R$ 2,00 por km a mais, mínimo R$ 12,00, até 30 km, de carro (× 1,3), para cima a R$ 0,50', () => {
    expect(regraDoPedido(REGRA_PADRAO_DO_FRETE)).toEqual({
      taxaDeSaida: 12,
      kmIncluidos: 4,
      valorPorKm: 2,
      valorMinimo: 12,
      limiteKm: 30,
      arredondarPara: 0.5,
      veiculo: 'carro',
      multiplicadorDoCarro: 1.3,
    });
    // desligado de fábrica (16/10/2026): o frete fica a combinar até a dona ligar
    expect(REGRA_PADRAO_DO_FRETE.calcularPorDistancia).toBe(true);
  });
});

describe('a configuração do frete', () => {
  it('frete próprio: o valor fixo precisa ser maior que zero; a tabela do sistema não é conferida (é travada)', () => {
    expect(errosDaConfiguracaoDoFrete(REGRA_PADRAO_DO_FRETE)).toEqual([]);
    expect(errosDaConfiguracaoDoFrete({ ...REGRA_PADRAO_DO_FRETE, taxaDeSaida: -1 })).toEqual([]);
    expect(errosDaConfiguracaoDoFrete({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20 })).toEqual([]);
    for (const valorProprio of [0, -5, Number.NaN, undefined]) {
      expect(errosDaConfiguracaoDoFrete({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio })).toEqual(['Use um valor maior que zero.']);
    }
  });

  it('modo sistema (04/11/2026): a regra é sempre a do sistema; os valores gravados antes ficam guardados, mas não valem', () => {
    const antiga = { taxaDeSaida: 50, valorPorKm: 3, veiculo: 'moto' as const };
    expect(configuracaoDoFreteLida(antiga)).toEqual(REGRA_PADRAO_DO_FRETE);
    expect(configuracaoDoFreteLida({ ...antiga, modo: 'sistema' })).toEqual(REGRA_PADRAO_DO_FRETE);
    // gravar de novo não apaga os números antigos
    expect(configuracaoDoFreteParaGuardar(REGRA_PADRAO_DO_FRETE, undefined, antiga)).toEqual({ ...antiga, modo: 'sistema' });
  });

  it('frete próprio: guarda o modo e o valor fixo; sem valor válido, vale o frete do sistema', () => {
    const guardada = configuracaoDoFreteParaGuardar({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20 }, undefined);
    expect(guardada).toEqual({ modo: 'proprio', valorProprio: 20 });
    expect(configuracaoDoFreteLida(guardada)).toEqual({ ...REGRA_PADRAO_DO_FRETE, modo: 'proprio', valorProprio: 20 });
    expect(configuracaoDoFreteLida({ modo: 'proprio', valorProprio: 0 }).modo).toBe('sistema');
    // de volta ao sistema, o valor fixo fica guardado para depois
    expect(configuracaoDoFreteLida({ modo: 'sistema', valorProprio: 20 })).toEqual({ ...REGRA_PADRAO_DO_FRETE, valorProprio: 20 });
  });

  it('salvar no frete do sistema com o valor fixo vazio ou inválido mantém o valor fixo guardado', () => {
    const anterior = { modo: 'proprio' as const, valorProprio: 20 };
    for (const valorProprio of [undefined, Number.NaN, 0]) {
      expect(configuracaoDoFreteParaGuardar({ ...REGRA_PADRAO_DO_FRETE, modo: 'sistema', valorProprio }, undefined, anterior)).toEqual({ modo: 'sistema', valorProprio: 20 });
    }
    // um valor válido da tela troca o guardado
    expect(configuracaoDoFreteParaGuardar({ ...REGRA_PADRAO_DO_FRETE, modo: 'sistema', valorProprio: 30 }, undefined, anterior)).toEqual({ modo: 'sistema', valorProprio: 30 });
  });

  it('sem nada guardado, os valores de fábrica', () => {
    expect(configuracaoDoFreteLida(null)).toEqual(REGRA_PADRAO_DO_FRETE);
    // 03/11/2026: liga de fábrica; os liga/desliga antigos (`ligado` e `calcularPorDistancia`) não valem mais
    expect(configuracaoDoFreteLida({ calcularPorDistancia: false } as never).calcularPorDistancia).toBe(true);
    expect(configuracaoDoFreteLida({ ligado: false } as never)).not.toHaveProperty('ligado');
    // só o buffet desmarcar desliga
    expect(configuracaoDoFreteLida({ desligadoPeloBuffet: true })).toEqual({ ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: false });
    expect(configuracaoDoFreteParaGuardar({ ...REGRA_PADRAO_DO_FRETE, calcularPorDistancia: false }, undefined)).toMatchObject({ desligadoPeloBuffet: true });
    expect(configuracaoDoFreteParaGuardar(REGRA_PADRAO_DO_FRETE, undefined)).not.toHaveProperty('desligadoPeloBuffet');
  });
});

describe('o endereço para o mapa e para o cache', () => {
  const e = { cep: '01310-100', logradouro: 'Av. Paulista', numero: '1000', complemento: 'Ap 5', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' };

  it('precisa de CEP, rua, número e cidade', () => {
    expect(enderecoCompletoParaOFrete(e)).toBe(true);
    expect(enderecoCompletoParaOFrete({ ...e, numero: ' ' })).toBe(false);
    expect(enderecoCompletoParaOFrete({ ...e, cep: '0131' })).toBe(false);
    expect(enderecoCompletoParaOFrete(undefined)).toBe(false);
  });

  it('o texto da busca leva rua, número, bairro, cidade, UF, CEP e Brasil (sem o complemento)', () => {
    expect(textoParaOMapa(e)).toBe('Av. Paulista, 1000, Bela Vista, São Paulo, SP, 01310-100, Brasil');
    expect(textoParaOMapa(e, false)).toBe('Av. Paulista, Bela Vista, São Paulo, SP, 01310-100, Brasil');
  });

  it('a chave do cache ignora acentos, maiúsculas, espaços e o complemento', () => {
    expect(chaveDoEnderecoDoFrete({ ...e, logradouro: 'AV  PAULISTA', cidade: 'Sao Paulo', complemento: 'outro' })).toBe(chaveDoEnderecoDoFrete({ ...e, logradouro: 'Av Paulista' }));
    expect(chaveDoEnderecoDoFrete({ ...e, numero: '1001' })).not.toBe(chaveDoEnderecoDoFrete(e));
  });
});

describe('o frete no pedido', () => {
  const itens: ItemDoPedido[] = [{ produtoId: 'x', nome: 'X', modo: 'unidades', quantidade: 2, precoAplicado: 50, valor: 100 }];
  const calculado = { situacao: 'calculado' as const, valor: 16.5, distanciaKm: 5.2, regra: MOTO, calculadoEm: '2026-10-15T10:00:00.000Z' };

  it('só o frete calculado entra no total', () => {
    expect(totais(itens)).toEqual({ subtotal: 100, total: 100 });
    expect(totais(itens, calculado)).toEqual({ subtotal: 100, total: 116.5 });
    expect(totais(itens, { situacao: 'a-combinar', motivo: 'falha', calculadoEm: '' })).toEqual({ subtotal: 100, total: 100 });
    expect(valorQueEntraNoTotal(undefined)).toBe(0);
  });

  it('o texto: o valor com a distância, "A combinar" (também o pedido antigo, sem o campo) ou a retirada', () => {
    const reais = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
    expect(textoDoFrete(calculado, false, reais)).toBe('R$ 16,50 (5,2 km)');
    // frete próprio (valor fixo): sem a distância
    expect(textoDoFrete({ situacao: 'calculado', valor: 20, calculadoEm: '' }, false, reais)).toBe('R$ 20,00');
    expect(textoDoFrete(undefined)).toBe('A combinar');
    expect(textoDoFrete({ situacao: 'a-combinar', motivo: 'acima-do-limite', distanciaKm: 40, calculadoEm: '' })).toBe('A combinar');
    expect(textoDoFrete(undefined, true)).toBe('Sem frete (retirada)');
  });
});
