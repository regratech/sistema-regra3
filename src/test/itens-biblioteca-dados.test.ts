// Dados da biblioteca: copiar, trazer a mudança e manter o meu (RPCs + cópia das fotos no Storage).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const rpcs: { nome: string; args: Record<string, unknown> }[] = [];
let respostasRpc: Record<string, { data: unknown; error: unknown }[]> = {};

const storage = { copy: vi.fn(), remove: vi.fn() };

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: (b: string) => ({
    copy: (...a: unknown[]) => storage.copy(b, ...a),
    remove: (...a: unknown[]) => storage.remove(b, ...a),
  }) } },
  cal: () => ({}),
  db: () => ({
    from: () => ({}),
    rpc: (nome: string, args: Record<string, unknown>) => {
      rpcs.push({ nome, args });
      return Promise.resolve((respostasRpc[nome] ?? []).shift() ?? { data: null, error: null });
    },
  }),
}));

import { copiarDaBiblioteca, trazerMudanca, manterOMeu } from '@/itens/dados/biblioteca-store';

const responde = (nome: string, ...rs: { data: unknown; error: unknown }[]) => { respostasRpc[nome] = rs; };
const rpcsDe = (nome: string) => rpcs.filter((r) => r.nome === nome);

beforeEach(() => {
  rpcs.length = 0; respostasRpc = {};
  storage.copy.mockReset().mockResolvedValue({ error: null });
  storage.remove.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('copiarDaBiblioteca', () => {
  const sel = { itens: ['i1'], fichas: ['f1'], acervo: ['a1', 'a2'] };

  it('chama a RPC e copia a foto de cada material que tem foto', async () => {
    responde('cad_copiar_da_biblioteca', { data: {
      copiados: 4, ja_tinha: 0, junto: 1,
      acervo: [{ id: 'n1', foto_da_biblioteca: 'regra3/abc.webp' }, { id: 'n2', foto_da_biblioteca: null }],
    }, error: null });
    const r = await copiarDaBiblioteca('emp1', sel);
    expect(rpcsDe('cad_copiar_da_biblioteca')[0].args).toEqual({ p_itens: ['i1'], p_fichas: ['f1'], p_acervo: ['a1', 'a2'] });
    expect(storage.copy).toHaveBeenCalledTimes(1);
    expect(storage.copy).toHaveBeenCalledWith('acervo-fotos', 'regra3/abc.webp', 'emp1/r3-abc.webp');
    expect(rpcsDe('cad_usar_foto_copiada')).toEqual([{ nome: 'cad_usar_foto_copiada', args: { p_id: 'n1', p_caminho: 'emp1/r3-abc.webp' } }]);
    expect(r).toEqual({ copiados: 4, ja_tinha: 0, junto: 1, fotosQueFalharam: 0 });
  });

  it('foto que falha conta em fotosQueFalharam e não lança', async () => {
    responde('cad_copiar_da_biblioteca', { data: {
      copiados: 2, ja_tinha: 0, junto: 0,
      acervo: [{ id: 'n1', foto_da_biblioteca: 'regra3/a.webp' }, { id: 'n2', foto_da_biblioteca: 'regra3/b.webp' }],
    }, error: null });
    storage.copy.mockResolvedValueOnce({ error: { message: 'boom' } }).mockResolvedValueOnce({ error: null });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await copiarDaBiblioteca('emp1', sel);
    expect(r.fotosQueFalharam).toBe(1);
    expect(rpcsDe('cad_usar_foto_copiada').map((x) => x.args.p_id)).toEqual(['n2']);
  });

  it('destino que já existe conta como sucesso', async () => {
    responde('cad_copiar_da_biblioteca', { data: { copiados: 1, ja_tinha: 0, junto: 0, acervo: [{ id: 'n1', foto_da_biblioteca: 'regra3/a.webp' }] }, error: null });
    storage.copy.mockResolvedValueOnce({ error: { message: 'The resource already exists', statusCode: '409' } });
    const r = await copiarDaBiblioteca('emp1', sel);
    expect(r.fotosQueFalharam).toBe(0);
    expect(rpcsDe('cad_usar_foto_copiada')).toHaveLength(1);
  });

  it('erro da RPC vira Error com a mensagem do banco', async () => {
    responde('cad_copiar_da_biblioteca', { data: null, error: { message: 'Só um buffet copia da biblioteca.' } });
    await expect(copiarDaBiblioteca('emp1', sel)).rejects.toThrow('Só um buffet copia da biblioteca.');
    responde('cad_copiar_da_biblioteca', { data: null, error: { message: 'x' } });
    await expect(copiarDaBiblioteca('emp1', sel)).rejects.toBeInstanceOf(Error);
  });
});

describe('trazerMudanca', () => {
  it('passa os parâmetros da RPC', async () => {
    responde('cad_trazer_mudanca', { data: { foto_da_biblioteca: null, foto_antiga: null }, error: null });
    await trazerMudanca('emp1', 'item', 'x1', true);
    expect(rpcsDe('cad_trazer_mudanca')[0].args).toEqual({ p_tipo: 'item', p_id: 'x1', p_usar_custo: true });
    expect(storage.copy).not.toHaveBeenCalled();
  });

  it('foto nova: copia, grava o caminho e só depois remove a antiga do dono', async () => {
    responde('cad_trazer_mudanca', { data: { foto_da_biblioteca: 'regra3/novo.webp', foto_antiga: 'emp1/r3-velho.webp' }, error: null });
    const ordem: string[] = [];
    storage.copy.mockImplementation(async () => { ordem.push('copy'); return { error: null }; });
    storage.remove.mockImplementation(async () => { ordem.push('remove'); return { error: null }; });
    const r = await trazerMudanca('emp1', 'acervo', 'a1');
    expect(storage.copy).toHaveBeenCalledWith('acervo-fotos', 'regra3/novo.webp', 'emp1/r3-novo.webp');
    expect(rpcsDe('cad_usar_foto_copiada')[0].args).toEqual({ p_id: 'a1', p_caminho: 'emp1/r3-novo.webp' });
    expect(storage.remove).toHaveBeenCalledWith('acervo-fotos', ['emp1/r3-velho.webp']);
    expect(ordem).toEqual(['copy', 'remove']);
    expect(r).toEqual({ fotoFalhou: false });
  });

  it('não remove foto antiga que não é do dono', async () => {
    responde('cad_trazer_mudanca', { data: { foto_da_biblioteca: 'regra3/novo.webp', foto_antiga: 'regra3/velho.webp' }, error: null });
    await trazerMudanca('emp1', 'acervo', 'a1');
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('a cópia da foto falha: devolve fotoFalhou, não lança e mantém a antiga', async () => {
    responde('cad_trazer_mudanca', { data: { foto_da_biblioteca: 'regra3/novo.webp', foto_antiga: 'emp1/r3-velho.webp' }, error: null });
    storage.copy.mockResolvedValueOnce({ error: { message: 'boom' } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await trazerMudanca('emp1', 'acervo', 'a1');
    expect(r).toEqual({ fotoFalhou: true });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('a biblioteca tirou a foto: remove só o arquivo antigo do dono', async () => {
    responde('cad_trazer_mudanca', { data: { foto_da_biblioteca: null, foto_antiga: 'emp1/r3-velho.webp' }, error: null });
    const r = await trazerMudanca('emp1', 'acervo', 'a1');
    expect(storage.copy).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith('acervo-fotos', ['emp1/r3-velho.webp']);
    expect(r).toEqual({ fotoFalhou: false });
  });

  it('erro da RPC vira Error com a mensagem do banco', async () => {
    responde('cad_trazer_mudanca', { data: null, error: { message: 'Só um buffet copia da biblioteca.' } });
    await expect(trazerMudanca('emp1', 'ficha', 'f1')).rejects.toThrow('Só um buffet copia da biblioteca.');
  });
});

describe('manterOMeu', () => {
  it('devolve o número da RPC', async () => {
    responde('cad_manter_o_meu', { data: 3, error: null });
    expect(await manterOMeu('item', ['a', 'b', 'c'])).toBe(3);
    expect(rpcsDe('cad_manter_o_meu')[0].args).toEqual({ p_tipo: 'item', p_ids: ['a', 'b', 'c'] });
  });
  it('erro da RPC vira Error', async () => {
    responde('cad_manter_o_meu', { data: null, error: { message: 'nope' } });
    await expect(manterOMeu('item', ['a'])).rejects.toThrow('nope');
  });
});
