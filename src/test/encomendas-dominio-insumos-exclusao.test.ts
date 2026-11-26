import { describe, expect, it } from 'vitest';
import { atualizarInsumo, insumoAtivo, usosDoInsumo, type Insumo } from '@/encomendas/dominio/insumos';

const base = (extra: Partial<Insumo> & { id: string; nome: string }): Insumo => ({
  categoria: 'SECOS',
  unidade: 'kg',
  precoPorEmbalagem: 10,
  quantidadeNaEmbalagem: 1,
  alertaQuando: 'atingir',
  precoDefinido: false,
  saldo: 0,
  ...extra,
});
describe('excluir ou desativar um insumo (5.9)', () => {
  const farinha = base({
    id: 'farinha',
    nome: 'Farinha de trigo',
    outrosNomes: ['farinha'],
  });
  const vazio = {
    receitas: [],
    movimentacoes: [],
    tarefas: [],
    listaDeCompras: [],
  };
  it('nunca usado: pode excluir (lista vazia)', () => {
    expect(usosDoInsumo(farinha, vazio)).toEqual([]);
  });
  it('cada ligação diz o motivo: receitas (da planilha e novas), histórico, saldo, tarefas e lista de compras', () => {
    const receitas = [
      {
        titulo: 'Bolo',
        blocos: [
          {
            nome: 'Massa',
            ingredientes: [['Farinha de Trigo', 1, 'kg', 1, 1, 5, 5]],
            ligacoes: [null],
          },
        ],
      },
      {
        titulo: 'Pão',
        blocos: [
          {
            nome: 'Massa',
            ingredientes: [['farinha', 1, 'kg', 1, 1, 5, 5]],
            ligacoes: [null],
          },
        ],
      },
      {
        titulo: 'Torta',
        blocos: [],
        componentes: [{ tipo: 'insumo', id: 'farinha' }],
      },
      {
        titulo: 'Outra',
        blocos: [],
        componentes: [{ tipo: 'preparo', id: 'farinha' }],
      },
    ];
    const usos = usosDoInsumo(farinha, {
      receitas,
      movimentacoes: [{ alvo: 'insumo', alvoId: 'farinha' }],
      tarefas: [{ baixa: { linhas: [{ alvo: 'insumo', alvoId: 'farinha' }] } }],
      listaDeCompras: [{ chave: 'farinha de trigo' }],
    });
    expect(usos).toEqual([
      'Usado na receita Bolo.',
      'Usado na receita Pão.',
      'Usado na receita Torta.',
      'Tem histórico de movimentações.',
      'Aparece em tarefas de produção.',
      'Está na lista de compras.',
    ]);
  });
  it('saldo diferente de zero, ou uma movimentação já registrada, também prendem o insumo', () => {
    expect(usosDoInsumo({ ...farinha, saldo: 2 }, vazio)).toEqual(['Tem histórico de movimentações.']);
    expect(usosDoInsumo({ ...farinha, ultimaMovimentacaoEm: '2026-10-14T10:00:00Z' }, vazio)).toEqual(['Tem histórico de movimentações.']);
  });
  it('desativado é `ativo: false`; sem o campo, está ativo; salvar o cadastro não reativa', () => {
    expect(insumoAtivo(farinha)).toBe(true);
    expect(insumoAtivo({ ...farinha, ativo: false })).toBe(false);
    expect(atualizarInsumo({ ...farinha, ativo: false }, { ...farinha, precoPorEmbalagem: 12 })).toMatchObject({ ativo: false });
    expect(atualizarInsumo(farinha, { ...farinha, precoPorEmbalagem: 12 })).not.toHaveProperty('ativo');
  });
});
