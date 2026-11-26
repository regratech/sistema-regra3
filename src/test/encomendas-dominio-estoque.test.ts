import { describe, expect, it } from 'vitest';
import {
  ajusteParaSaldo,
  aplicarMovimentacao,
  MENSAGEM_CONTADO_IGUAL,
  MENSAGEM_SALDO_INSUFICIENTE,
  MENSAGEM_SEM_MOTIVO_DA_PERDA,
  MENSAGEM_SEM_MOTIVO_DO_AJUSTE,
  MOTIVOS_DA_PERDA,
  motivoDaPerda,
  previaDoSaldo,
  MENSAGEM_SEM_RESPONSAVEL,
  movimentacoesDoAlvo,
  saldoPelasMovimentacoes,
  validarPreparo,
  type Movimentacao,
  type NovaMovimentacao,
  type SaldoDoAlvo,
} from '@/encomendas/dominio/estoque';
import { ErroDeUnidade } from '@/encomendas/dominio/insumos';

/** Um estoque de um insumo só, em memória: lança e guarda o histórico e o saldo. */
function estoque(inicial: SaldoDoAlvo = { saldo: 0, unidade: 'g' }) {
  let atual = inicial;
  const historico: Movimentacao[] = [];
  let n = 0;
  return {
    historico,
    saldo: () => atual.saldo,
    lancar(nova: Partial<NovaMovimentacao> & Pick<NovaMovimentacao, 'tipo' | 'quantidade'>) {
      const completa: NovaMovimentacao = { alvo: 'insumo', alvoId: 'farinha', chaveDaOperacao: `op-${n + 1}`, ...nova };
      const { movimentacao, saldo, repetida } = aplicarMovimentacao(atual, historico, completa, { id: `m${n + 1}`, data: `2026-10-13T10:00:0${n}.000Z`, custoUnitario: 0.02 });
      if (!repetida) {
        n++;
        historico.push(movimentacao);
        atual = { ...atual, saldo, ultimaMovimentacaoEm: movimentacao.data };
      }
      return movimentacao;
    },
  };
}

describe('movimentações do estoque', () => {
  it('compra entra, consumo sai, e cada movimentação guarda o saldo depois e o retrato do custo', () => {
    const e = estoque();
    const compra = e.lancar({ tipo: 'compra', quantidade: 5, unidade: 'kg', origem: 'compra:farinha de trigo' });
    expect(compra).toMatchObject({ tipo: 'compra', quantidade: 5, unidade: 'kg', saldoDepois: 5000, unidadeDoSaldo: 'g', custoUnitario: 0.02, origem: 'compra:farinha de trigo', responsavel: '' });
    const consumo = e.lancar({ tipo: 'consumo', quantidade: 1200, origem: 'receita:torta' });
    expect(consumo).toMatchObject({ quantidade: -1200, unidade: 'g', saldoDepois: 3800 });
    expect(e.saldo()).toBe(3800);
  });
  it('o saldo é sempre a soma das movimentações (histórico íntegro)', () => {
    const e = estoque();
    e.lancar({ tipo: 'compra', quantidade: 2, unidade: 'kg' });
    e.lancar({ tipo: 'perda', quantidade: 150, responsavel: 'Ana', motivo: 'Descarte' });
    e.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 30, responsavel: 'Ana', motivo: 'Contagem' });
    e.lancar({ tipo: 'consumo', quantidade: 0.5, unidade: 'kg' });
    expect(e.saldo()).toBe(1380);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'g')).toBeCloseTo(1380, 9);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'kg')).toBeCloseTo(1.38, 9);
    expect(e.historico.map((m) => m.saldoDepois)).toEqual([2000, 1850, 1880, 1380]);
    expect(movimentacoesDoAlvo(e.historico, 'insumo', 'outro')).toEqual([]);
    expect(saldoPelasMovimentacoes(e.historico, 'preparo', 'farinha', 'g')).toBe(0); // estoques separados
  });
  it('a mesma chave de operação nunca lança duas vezes', () => {
    const e = estoque();
    const primeira = e.lancar({ tipo: 'compra', quantidade: 1000, chaveDaOperacao: 'compra:farinha:1' });
    const repetida = e.lancar({ tipo: 'compra', quantidade: 1000, chaveDaOperacao: 'compra:farinha:1' });
    expect(repetida).toBe(primeira);
    expect(e.saldo()).toBe(1000);
    expect(e.historico).toHaveLength(1);
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, chaveDaOperacao: '  ' })).toThrow('chave da operação');
  });
  it('saída maior que o saldo é recusada: não existe saldo negativo', () => {
    const e = estoque({ saldo: 100, unidade: 'g' });
    expect(() => e.lancar({ tipo: 'consumo', quantidade: 101 })).toThrow(MENSAGEM_SALDO_INSUFICIENTE);
    expect(() => e.lancar({ tipo: 'perda', quantidade: 1, unidade: 'kg', responsavel: 'Ana', motivo: 'Descarte' })).toThrow('A perda é maior que o saldo em estoque (100 g).');
    expect(() => e.lancar({ tipo: 'ajuste', sentido: 'saida', quantidade: 500, responsavel: 'Ana', motivo: 'Contagem' })).toThrow(MENSAGEM_SALDO_INSUFICIENTE);
    expect(e.saldo()).toBe(100);
    expect(e.lancar({ tipo: 'consumo', quantidade: 0.1, unidade: 'kg' }).saldoDepois).toBe(0); // sair o saldo inteiro pode
    expect(e.historico).toHaveLength(1);
  });
  it('ajuste e perda exigem o nome do responsável; o ajuste também diz o sentido', () => {
    const e = estoque({ saldo: 100, unidade: 'g' });
    expect(() => e.lancar({ tipo: 'perda', quantidade: 10 })).toThrow(MENSAGEM_SEM_RESPONSAVEL);
    expect(() => e.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 10, responsavel: '   ' })).toThrow(MENSAGEM_SEM_RESPONSAVEL);
    expect(() => e.lancar({ tipo: 'ajuste', quantidade: 10, responsavel: 'Ana', motivo: 'Contagem' })).toThrow('entrada ou uma saída');
    expect(e.lancar({ tipo: 'perda', quantidade: 10, responsavel: ' Ana ', motivo: ' Descarte ', observacao: ' caiu ' })).toMatchObject({ responsavel: 'Ana', quantidade: -10, motivo: 'Descarte', observacao: 'caiu' });
    expect(e.historico).toHaveLength(1);
  });
  it('recusa quantidade que não é positiva e unidade de outra grandeza', () => {
    const e = estoque();
    for (const quantidade of [0, -5, Number.NaN]) expect(() => e.lancar({ tipo: 'compra', quantidade })).toThrow('maior que zero');
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, unidade: 'L' })).toThrow(ErroDeUnidade);
    expect(() => e.lancar({ tipo: 'compra', quantidade: 1, custoUnitario: -1 })).toThrow('custo não pode ser negativo');
    expect(e.historico).toEqual([]);
  });
  it('o custo informado na movimentação vale como retrato; origem vazia é "manual"', () => {
    const e = estoque();
    expect(e.lancar({ tipo: 'compra', quantidade: 1000, custoUnitario: 0.025 })).toMatchObject({ custoUnitario: 0.025, origem: 'manual' });
  });
  it('ajuste para o saldo contado', () => {
    expect(ajusteParaSaldo(100, 130)).toEqual({ sentido: 'entrada', quantidade: 30 });
    expect(ajusteParaSaldo(100, 40)).toEqual({ sentido: 'saida', quantidade: 60 });
    expect(ajusteParaSaldo(100, 100)).toBeNull();
  });
});

describe('preparo pronto', () => {
  it('exige nome e unidade, recusa custo negativo e nome repetido', () => {
    expect(validarPreparo({ nome: 'Massa doce', unidade: 'g' })).toEqual([]);
    expect(validarPreparo({ nome: '', unidade: 'g' })).toContain('Informe o nome.');
    expect(validarPreparo({ nome: 'Massa', unidade: 'pote' as never })).toContain('Informe a unidade (g, kg, ml, L ou und).');
    expect(validarPreparo({ nome: 'Massa', unidade: 'g', custoUnitario: -1 })).toContain('O custo não pode ser negativo.');
    expect(validarPreparo({ nome: 'massa DOCE', unidade: 'g' }, [{ id: 'massa-doce', nome: 'Massa doce' }])).toContain('Já existe um preparo pronto com esse nome.');
    expect(validarPreparo({ id: 'massa-doce', nome: 'Massa doce', unidade: 'g' }, [{ id: 'massa-doce', nome: 'Massa doce' }])).toEqual([]);
  });
});

describe('Entrada, Perda e Ajuste (pedido de 16/10/2026)', () => {
  it('a perda pede o motivo (feita à mão); a automática, com origem própria, não', () => {
    const e = estoque({ saldo: 1000, unidade: 'g' });
    expect(() => e.lancar({ tipo: 'perda', quantidade: 10, responsavel: 'Ana' })).toThrow(MENSAGEM_SEM_MOTIVO_DA_PERDA);
    expect(() => e.lancar({ tipo: 'perda', quantidade: 10, responsavel: 'Ana', motivo: '   ' })).toThrow(MENSAGEM_SEM_MOTIVO_DA_PERDA);
    expect(e.lancar({ tipo: 'perda', quantidade: 10, responsavel: 'Ana', motivo: motivoDaPerda('Vencimento', 'lote de 10/10') })).toMatchObject({ motivo: 'Vencimento: lote de 10/10', quantidade: -10 });
    // a devolução da cozinha é um ajuste com origem própria: o motivo vem da observação, não é pedido
    expect(e.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 5, responsavel: 'Bia', origem: 'tarefa:t1' }).quantidade).toBe(5);
  });
  it('os motivos da perda: os da dona, e em "Outro Motivo" só o texto vale', () => {
    expect(MOTIVOS_DA_PERDA).toEqual(['Descarte', 'Vencimento', 'Deterioração', 'Outro Motivo']);
    expect(motivoDaPerda('Descarte', '')).toBe('Descarte');
    expect(motivoDaPerda('Deterioração', ' mofo ')).toBe('Deterioração: mofo');
    expect(motivoDaPerda('Outro Motivo', '')).toBe('');
    expect(motivoDaPerda('Outro Motivo', 'Caiu no chão')).toBe('Caiu no chão');
  });
  it('Inventário (03/11/2026): contagem igual ao saldo num insumo NUNCA movimentado lança 0 e passa a ser informado; já movimentado, segue recusada', () => {
    const e = estoque({ saldo: 0, unidade: 'L' });
    const primeira = e.lancar({ tipo: 'ajuste', saldoContado: 0, quantidade: 0, responsavel: 'Dona', motivo: 'Inventário', origem: 'inventario' });
    expect(primeira).toMatchObject({ tipo: 'ajuste', quantidade: 0, saldoDepois: 0, motivo: 'Inventário', origem: 'inventario', responsavel: 'Dona' });
    expect(Object.is(primeira.quantidade, -0)).toBe(false);
    expect(e.saldo()).toBe(0);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'L')).toBe(0);
    // agora já movimentado: o mesmo ajuste à mão é recusado como sempre
    expect(() => e.lancar({ tipo: 'ajuste', saldoContado: 0, quantidade: 0, responsavel: 'Dona', motivo: 'Contagem' })).toThrow(MENSAGEM_CONTADO_IGUAL);
    // fora do ajuste pela contagem, quantidade 0 continua recusada, mesmo nunca movimentado
    const nova = estoque({ saldo: 0, unidade: 'L' });
    expect(() => nova.lancar({ tipo: 'compra', quantidade: 0 })).toThrow('A quantidade precisa ser maior que zero.');
    expect(() => nova.lancar({ tipo: 'ajuste', sentido: 'entrada', quantidade: 0, responsavel: 'Dona', motivo: 'x' })).toThrow('A quantidade precisa ser maior que zero.');
  });
  it('a perda nunca passa do saldo: a recusa diz quanto há (em kg também, convertido)', () => {
    const e = estoque({ saldo: 1.5, unidade: 'kg' });
    expect(() => e.lancar({ tipo: 'perda', quantidade: 1600, unidade: 'g', responsavel: 'Ana', motivo: 'Descarte' })).toThrow('A perda é maior que o saldo em estoque (1,5 kg).');
    expect(e.lancar({ tipo: 'perda', quantidade: 1500, unidade: 'g', responsavel: 'Ana', motivo: 'Descarte' }).saldoDepois).toBe(0);
    expect(previaDoSaldo({ saldo: 1, unidade: 'kg' }, 'perda', 2, 'kg')).toEqual({ erro: 'A perda é maior que o saldo em estoque (1 kg). Se a contagem está diferente, use o ajuste.' });
  });
  it('ajuste pela quantidade FINAL contada: o sistema lança a diferença (para cima ou para baixo), em outra unidade da mesma medida', () => {
    const e = estoque({ saldo: 1800, unidade: 'g' });
    const baixa = e.lancar({ tipo: 'ajuste', saldoContado: 1.5, unidade: 'kg', quantidade: 0, responsavel: 'Ana', motivo: 'Contagem do estoque' });
    expect(baixa).toMatchObject({ tipo: 'ajuste', quantidade: -0.3, unidade: 'kg', saldoDepois: 1500, motivo: 'Contagem do estoque' });
    const sobe = e.lancar({ tipo: 'ajuste', saldoContado: 2000, quantidade: 0, responsavel: 'Ana', motivo: 'Contagem' });
    expect(sobe).toMatchObject({ quantidade: 500, saldoDepois: 2000 });
    expect(e.lancar({ tipo: 'ajuste', saldoContado: 0, quantidade: 0, responsavel: 'Ana', motivo: 'Tudo estragou' }).saldoDepois).toBe(0);
    expect(() => e.lancar({ tipo: 'ajuste', saldoContado: 0, quantidade: 0, responsavel: 'Ana', motivo: 'De novo' })).toThrow(MENSAGEM_CONTADO_IGUAL);
    expect(() => e.lancar({ tipo: 'ajuste', saldoContado: 10, quantidade: 0, responsavel: 'Ana' })).toThrow(MENSAGEM_SEM_MOTIVO_DO_AJUSTE);
    expect(() => e.lancar({ tipo: 'ajuste', saldoContado: -1, quantidade: 0, responsavel: 'Ana', motivo: 'x' })).toThrow('saldo contado');
    expect(() => e.lancar({ tipo: 'ajuste', saldoContado: 1, unidade: 'L', quantidade: 0, responsavel: 'Ana', motivo: 'x' })).toThrow(ErroDeUnidade);
    expect(saldoPelasMovimentacoes(e.historico, 'insumo', 'farinha', 'g')).toBeCloseTo(0 - 1800, 9); // começou com 1800 fora do histórico
  });
  it('a mesma chave do ajuste pela contagem não lança duas vezes, mesmo que o saldo mude no meio', () => {
    const e = estoque({ saldo: 100, unidade: 'g' });
    const primeira = e.lancar({ tipo: 'ajuste', saldoContado: 80, quantidade: 0, responsavel: 'Ana', motivo: 'Contagem', chaveDaOperacao: 'aj-1' });
    expect(e.lancar({ tipo: 'ajuste', saldoContado: 80, quantidade: 0, responsavel: 'Ana', motivo: 'Contagem', chaveDaOperacao: 'aj-1' })).toBe(primeira);
    expect(e.saldo()).toBe(80);
  });
  it('preparo: o estoque mínimo não pode ser negativo', () => {
    expect(validarPreparo({ nome: 'Creme Base', unidade: 'kg', estoqueMinimo: -1 })).toContain('O estoque mínimo não pode ser negativo.');
    expect(validarPreparo({ nome: 'Creme Base', unidade: 'kg', estoqueMinimo: 2 })).toEqual([]);
  });
});
