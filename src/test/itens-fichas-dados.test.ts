// Leitura e gravação das fichas técnicas: a conversão do banco, os filtros de dono e a chamada da função de gravar.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProdutosEscopo } from '@/hooks/use-produtos';
import type { DadosDaFicha } from '@/itens/dominio/fichas';

// Um construtor de consulta falso: guarda cada chamada e responde na que fecha (`range`, `single`, `eq` final).
const chamadas: { tabela: string; passos: [string, unknown[]][] }[] = [];
const rpcs: { nome: string; args: Record<string, unknown> }[] = [];
let respostas: { data: unknown; error: unknown }[] = [];

function consultaFalsa(tabela: string) {
  const registro = { tabela, passos: [] as [string, unknown[]][] };
  chamadas.push(registro);
  const resposta = () => respostas.shift() ?? { data: [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'neq', 'is', 'order', 'range', 'single']) {
    q[m] = (...args: unknown[]) => { registro.passos.push([m, args]); return q; };
  }
  q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, ko);
  return q;
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {}, cal: () => ({}),
  db: () => ({
    from: (t: string) => consultaFalsa(t),
    rpc: (nome: string, args: Record<string, unknown>) => {
      rpcs.push({ nome, args });
      return Promise.resolve(respostas.shift() ?? { data: null, error: null });
    },
  }),
}));

import {
  fichaDoBanco, componenteDoBanco, listarFichas, listarComponentes, salvarFicha, excluirFicha,
} from '@/itens/dados/fichas-store';
import { useCadastroDasFichas } from '@/itens/dados/fichas-consultas';

const linhaFicha = (o: Record<string, unknown> = {}) => ({
  id: 'f1', empresa_id: null, tipo: 'prato', nome: 'Risoto', categoria: 'Pratos principais', descricao: null,
  rendimento_quantidade: '5000', rendimento_unidade: 'g', porcao_quantidade: null, fator_correcao: '1',
  passos: null, observacoes: null, estimada: false, ativo: true, custo_informado: null, versao: 1,
  origem_id: null, origem_versao: null, criado_em: '2026-11-26T12:00:00Z', atualizado_em: '2026-11-26T12:00:00Z', ...o,
});

const linhaComp = (o: Record<string, unknown> = {}) => ({
  id: 'c1', ficha_id: 'f1', ordem: 1, item_id: 'i1', preparo_id: null, quantidade: '0.180', unidade: 'kg',
  ficha: { empresa_id: null }, ...o,
});

const passosDe = (i: number, m: string) => chamadas[i].passos.filter(([n]) => n === m).map(([, a]) => a);

beforeEach(() => { chamadas.length = 0; rpcs.length = 0; respostas = []; });

describe('fichaDoBanco / componenteDoBanco', () => {
  it('converte numeric em número, mantém null e troca passos nulos por lista vazia', () => {
    const f = fichaDoBanco(linhaFicha({ custo_informado: '12.5' }));
    expect(f.rendimento_quantidade).toBe(5000);
    expect(f.porcao_quantidade).toBeNull();
    expect(f.fator_correcao).toBe(1);
    expect(f.custo_informado).toBe(12.5);
    expect(f.passos).toEqual([]);
    expect(fichaDoBanco(linhaFicha({ porcao_quantidade: '250', passos: ['a', 'b'] }))).toMatchObject({ porcao_quantidade: 250, passos: ['a', 'b'] });
  });

  it('componente: quantidade vira número e o objeto embutido da ficha sai', () => {
    const c = componenteDoBanco(linhaComp());
    expect(c.quantidade).toBe(0.18);
    expect('ficha' in c).toBe(false);
    expect(c.preparo_id).toBeNull();
  });
});

describe('listarFichas', () => {
  it('biblioteca: empresa_id nulo, ordem nome e id', async () => {
    respostas = [{ data: [linhaFicha()], error: null }];
    const fichas = await listarFichas(null);
    expect(chamadas[0].tabela).toBe('cad_ficha');
    expect(passosDe(0, 'is')).toEqual([['empresa_id', null]]);
    expect(passosDe(0, 'order').map((a) => a[0])).toEqual(['nome', 'id']);
    expect(fichas[0].rendimento_quantidade).toBe(5000);
  });

  it('buffet: filtra pela empresa', async () => {
    await listarFichas('emp1');
    expect(passosDe(0, 'eq')).toEqual([['empresa_id', 'emp1']]);
    expect(passosDe(0, 'is')).toEqual([]);
  });

  it('lê em páginas de 1000 e lança o erro do banco', async () => {
    const cheia = Array.from({ length: 1000 }, (_, k) => linhaFicha({ id: `a${k}` }));
    respostas = [{ data: cheia, error: null }, { data: [linhaFicha({ id: 'z' })], error: null }];
    expect(await listarFichas(null)).toHaveLength(1001);
    expect(passosDe(1, 'range')).toEqual([[1000, 1999]]);
    respostas = [{ data: null, error: new Error('falhou') }];
    await expect(listarFichas(null)).rejects.toThrow('falhou');
  });
});

describe('listarComponentes', () => {
  it('filtra o dono pela ficha, com junção interna', async () => {
    respostas = [{ data: [linhaComp()], error: null }];
    const comps = await listarComponentes(null);
    expect(chamadas[0].tabela).toBe('cad_ficha_componente');
    expect(String(passosDe(0, 'select')[0][0])).toContain('ficha:cad_ficha!ficha_id!inner(empresa_id)');
    expect(passosDe(0, 'is')).toEqual([['ficha.empresa_id', null]]);
    expect(passosDe(0, 'order').map((a) => a[0])).toEqual(['ficha_id', 'ordem', 'id']);
    expect('ficha' in comps[0]).toBe(false);
    await listarComponentes('emp1');
    expect(passosDe(1, 'eq')).toEqual([['ficha.empresa_id', 'emp1']]);
  });

  it('pagina até a página vir com menos de 1000', async () => {
    const cheia = Array.from({ length: 1000 }, (_, k) => linhaComp({ id: `c${k}` }));
    respostas = [{ data: cheia, error: null }, { data: [linhaComp({ id: 'z' })], error: null }];
    expect(await listarComponentes(null)).toHaveLength(1001);
    expect(passosDe(0, 'range')).toEqual([[0, 999]]);
    expect(passosDe(1, 'range')).toEqual([[1000, 1999]]);
  });
});

describe('salvarFicha', () => {
  const dados: DadosDaFicha = {
    empresa_id: 'emp1', tipo: 'prato', nome: 'Risoto', categoria: 'Pratos principais', descricao: null,
    rendimento_quantidade: 5000, rendimento_unidade: 'g', porcao_quantidade: 250, fator_correcao: 1,
    passos: ['Cozinhar'], observacoes: null, estimada: false, ativo: true,
  };
  const comps = [{ item_id: 'i1', preparo_id: null, quantidade: 0.18, unidade: 'kg' as const }];

  it('nova: chama a função sem id e sem campos do banco, e devolve o id', async () => {
    respostas = [{ data: 'novo-id', error: null }];
    const id = await salvarFicha({ ...dados, id: undefined }, comps);
    expect(id).toBe('novo-id');
    expect(rpcs[0].nome).toBe('cad_salvar_ficha');
    const pf = rpcs[0].args.p_ficha as Record<string, unknown>;
    for (const c of ['id', 'versao', 'origem_id', 'origem_versao', 'legado_receita_id', 'custo_informado', 'criado_em', 'atualizado_em']) {
      expect(c in pf).toBe(false);
    }
    expect(pf.empresa_id).toBe('emp1');
    expect(pf.nome).toBe('Risoto');
    expect(rpcs[0].args.p_componentes).toEqual(comps);
  });

  it('edição: manda o id e todos os campos, inclusive os nulos', async () => {
    respostas = [{ data: 'f1', error: null }];
    await salvarFicha({ ...dados, id: 'f1', empresa_id: null, porcao_quantidade: null }, comps);
    const pf = rpcs[0].args.p_ficha as Record<string, unknown>;
    expect(pf.id).toBe('f1');
    expect(pf.empresa_id).toBeNull();
    expect(pf.porcao_quantidade).toBeNull();
    expect(pf.descricao).toBeNull();
  });

  it('lança o erro da função', async () => {
    respostas = [{ data: null, error: new Error('Inclua pelo menos um item ou preparo.') }];
    await expect(salvarFicha(dados, comps)).rejects.toThrow('Inclua pelo menos');
  });
});

describe('excluirFicha', () => {
  it('apaga pelo id, pede a linha apagada de volta e lança o erro', async () => {
    respostas = [{ data: [{ id: 'f1' }], error: null }];
    await excluirFicha('f1');
    expect(chamadas[0].tabela).toBe('cad_ficha');
    expect(passosDe(0, 'delete')).toEqual([[]]);
    expect(passosDe(0, 'eq')).toEqual([['id', 'f1']]);
    expect(passosDe(0, 'select')).toEqual([['id']]);
    respostas = [{ data: null, error: new Error('em uso') }];
    await expect(excluirFicha('f2')).rejects.toThrow('em uso');
  });

  it('nenhuma linha apagada (não existe ou o RLS não deixou): lança, nunca finge que apagou', async () => {
    respostas = [{ data: [], error: null }];
    await expect(excluirFicha('f3')).rejects.toThrow('Ficha não encontrada ou sem permissão.');
    respostas = [{ data: null, error: null }];
    await expect(excluirFicha('f4')).rejects.toThrow('Ficha não encontrada ou sem permissão.');
  });
});

describe('useCadastroDasFichas', () => {
  const escopo = (o: Partial<ProdutosEscopo>): ProdutosEscopo => ({
    isAdmin: false, empresaId: null, podeEditar: true, pronto: false, carregando: false, erro: null, ...o,
  });
  const envolver = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, children);

  it('escopo que falhou: o erro é o do escopo e não fica carregando para sempre', () => {
    const falha = new Error('sem empresa');
    const { result } = renderHook(() => useCadastroDasFichas(escopo({ erro: falha })), { wrapper: envolver });
    expect(result.current.erro).toBe(falha);
    expect(result.current.carregando).toBe(false);
    expect(result.current.cadastro).toBeNull();
  });

  it('escopo ainda resolvendo, sem erro: carregando', () => {
    const { result } = renderHook(() => useCadastroDasFichas(escopo({ carregando: true })), { wrapper: envolver });
    expect(result.current.erro).toBeNull();
    expect(result.current.carregando).toBe(true);
  });
});
