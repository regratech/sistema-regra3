// Leitura e gravação dos itens comprados: a conversão do banco e os filtros de dono.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { DadosDoItem } from '@/itens/dominio/itens';

// Um construtor de consulta falso: guarda cada chamada e responde na que fecha (`range`, `single`, `eq` final).
const chamadas: { tabela: string; passos: [string, unknown[]][] }[] = [];
let respostas: { data: unknown; error: unknown }[] = [];

function consultaFalsa(tabela: string) {
  const registro = { tabela, passos: [] as [string, unknown[]][] };
  chamadas.push(registro);
  const resposta = () => respostas.shift() ?? { data: [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'is', 'order', 'range', 'single']) {
    q[m] = (...args: unknown[]) => { registro.passos.push([m, args]); return q; };
  }
  // Quem espera a consulta (await) recebe a próxima resposta.
  q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, ko);
  return q;
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {}, cal: () => ({}), db: () => ({ from: (t: string) => consultaFalsa(t) }),
}));

import {
  itemDoBanco, listarItens, salvarItem, excluirItem, ligarFornecedor, desligarFornecedor, tornarPreferencial,
} from '@/itens/dados/store';

const linha = (o: Record<string, unknown> = {}) => ({
  id: 'i1', empresa_id: null, tipo: 'bebida', codigo: null, nome: 'Suco', categoria: 'Bebidas sem álcool',
  subcategoria: null, unidade: 'L', fc: null, tipo_embalagem: null, preco_embalagem: '14.50',
  quantidade_embalagem: '2', preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null,
  observacoes: null, ativo: true, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-24T12:00:00Z', atualizado_em: '2026-11-24T12:00:00Z', ...o,
});

const passosDe = (i: number, m: string) => chamadas[i].passos.filter(([n]) => n === m).map(([, a]) => a);

beforeEach(() => { chamadas.length = 0; respostas = []; });

describe('itemDoBanco', () => {
  it('converte numeric em número e mantém null', () => {
    const i = itemDoBanco(linha({ fc: null, preco_embalagem: null }));
    expect(i.quantidade_embalagem).toBe(2);
    expect(i.fc).toBeNull();
    expect(i.preco_embalagem).toBeNull();
    expect(itemDoBanco(linha()).preco_embalagem).toBe(14.5);
    expect(itemDoBanco(linha({ fc: '1.25' })).fc).toBe(1.25);
  });
});

describe('listarItens', () => {
  it('biblioteca: filtra tipo e empresa_id nulo', async () => {
    respostas = [{ data: [linha()], error: null }];
    const itens = await listarItens('bebida', null);
    expect(passosDe(0, 'eq')).toEqual([['tipo', 'bebida']]);
    expect(passosDe(0, 'is')).toEqual([['empresa_id', null]]);
    expect(passosDe(0, 'order')[0][0]).toBe('nome');
    expect(itens[0].preco_embalagem).toBe(14.5);
  });

  it('buffet: filtra pela empresa', async () => {
    respostas = [{ data: [], error: null }];
    await listarItens('bebida', 'emp1');
    expect(passosDe(0, 'eq')).toEqual([['tipo', 'bebida'], ['empresa_id', 'emp1']]);
    expect(passosDe(0, 'is')).toEqual([]);
  });

  it('lê em páginas de 1000 até a última', async () => {
    const cheia = Array.from({ length: 1000 }, (_, k) => linha({ id: `a${k}` }));
    respostas = [{ data: cheia, error: null }, { data: [linha({ id: 'z' })], error: null }];
    const itens = await listarItens('bebida', null);
    expect(itens).toHaveLength(1001);
    expect(passosDe(0, 'range')).toEqual([[0, 999]]);
    expect(passosDe(1, 'range')).toEqual([[1000, 1999]]);
  });

  it('lança o erro do banco', async () => {
    respostas = [{ data: null, error: new Error('falhou') }];
    await expect(listarItens('bebida', null)).rejects.toThrow('falhou');
  });
});

describe('salvarItem', () => {
  const dados: DadosDoItem = {
    empresa_id: 'emp1', tipo: 'bebida', codigo: null, nome: 'Suco', categoria: 'Bebidas sem álcool',
    subcategoria: null, unidade: 'L', fc: null, tipo_embalagem: null, preco_embalagem: 14.5,
    quantidade_embalagem: 2, preco_base_fonte: null, preco_base_data: null, marca: null, codigo_barras: null,
    observacoes: null, ativo: true,
  };

  it('insere sem mandar id nem campos do banco', async () => {
    respostas = [{ data: linha(), error: null }];
    await salvarItem({ ...dados, id: undefined });
    const [corpo] = passosDe(0, 'insert')[0] as [Record<string, unknown>];
    expect('id' in corpo).toBe(false);
    for (const c of ['versao', 'origem_id', 'origem_versao', 'criado_em', 'atualizado_em', 'legado_produto_id']) {
      expect(c in corpo).toBe(false);
    }
    expect(corpo.nome).toBe('Suco');
  });

  it('atualiza pelo id, sem o id no corpo', async () => {
    respostas = [{ data: linha(), error: null }];
    await salvarItem({ ...dados, id: 'i1' });
    expect(passosDe(0, 'update')).toHaveLength(1);
    expect('id' in (passosDe(0, 'update')[0][0] as object)).toBe(false);
    expect(passosDe(0, 'eq')).toEqual([['id', 'i1']]);
  });
});

describe('fornecedores', () => {
  it('exclui item e desliga fornecedor pelo id', async () => {
    await excluirItem('i1');
    await desligarFornecedor('l1');
    expect(chamadas.map((c) => c.tabela)).toEqual(['cad_item', 'cad_item_fornecedor']);
    expect(passosDe(0, 'eq')).toEqual([['id', 'i1']]);
    expect(passosDe(1, 'eq')).toEqual([['id', 'l1']]);
  });

  it('liga sem mandar id indefinido', async () => {
    await ligarFornecedor({
      empresa_id: 'emp1', item_id: 'i1', fornecedor_id: 'f1', preco: null, unidade: null, preferencial: false,
    });
    const [corpo] = passosDe(0, 'insert')[0] as [Record<string, unknown>];
    expect('id' in corpo).toBe(false);
  });

  it('tornarPreferencial desmarca as outras ANTES de marcar a escolhida', async () => {
    await tornarPreferencial('i1', 'l2');
    expect(chamadas).toHaveLength(2);
    expect(passosDe(0, 'update')).toEqual([[{ preferencial: false }]]);
    expect(passosDe(0, 'eq')).toEqual([['item_id', 'i1']]);
    expect(passosDe(0, 'neq')).toEqual([['id', 'l2']]);
    expect(passosDe(1, 'update')).toEqual([[{ preferencial: true }]]);
    expect(passosDe(1, 'eq')).toEqual([['id', 'l2']]);
  });
});
