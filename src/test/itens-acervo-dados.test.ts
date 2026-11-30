// Leitura, gravação e fotos do acervo: conversão do banco, filtros de dono e o Storage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { DadosDoAcervo } from '@/itens/dominio/acervo';

const chamadas: { tabela: string; passos: [string, unknown[]][] }[] = [];
let respostas: { data: unknown; error: unknown }[] = [];

function consultaFalsa(tabela: string) {
  const registro = { tabela, passos: [] as [string, unknown[]][] };
  chamadas.push(registro);
  const resposta = () => respostas.shift() ?? { data: [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'is', 'order', 'range', 'single']) {
    q[m] = (...args: unknown[]) => { registro.passos.push([m, args]); return q; };
  }
  q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, ko);
  return q;
}

const storage = {
  upload: vi.fn(),
  remove: vi.fn(),
  createSignedUrls: vi.fn(),
};

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: (b: string) => ({
    upload: (...a: unknown[]) => storage.upload(b, ...a),
    remove: (...a: unknown[]) => storage.remove(b, ...a),
    createSignedUrls: (...a: unknown[]) => storage.createSignedUrls(b, ...a),
  }) } },
  cal: () => ({}),
  db: () => ({ from: (t: string) => consultaFalsa(t) }),
}));

import {
  acervoDoBanco, listarAcervo, salvarAcervo, excluirAcervo, pastaDoDono, enviarFoto, removerFoto, urlsDasFotos,
  BUCKET_ACERVO,
} from '@/itens/dados/acervo-store';

const linha = (o: Record<string, unknown> = {}) => ({
  id: 'a1', empresa_id: null, nome: 'Prato raso', subcategoria: 'Pratos e xícaras', preco_compra: '12.90',
  fator_locacao_pct: '15', cor: null, material: null, medidas: null, diametro_cm: '27.5', volume_l: null,
  quantidade: 40, foto_caminho: null, preco_base_fonte: null, preco_base_data: null, observacoes: null,
  ativo: true, versao: 1, origem_id: null, origem_versao: null,
  criado_em: '2026-11-27T12:00:00Z', atualizado_em: '2026-11-27T12:00:00Z', ...o,
});

const passosDe = (i: number, m: string) => chamadas[i].passos.filter(([n]) => n === m).map(([, a]) => a);

beforeEach(() => {
  chamadas.length = 0; respostas = [];
  storage.upload.mockReset().mockResolvedValue({ error: null });
  storage.remove.mockReset().mockResolvedValue({ error: null });
  storage.createSignedUrls.mockReset().mockResolvedValue({ data: [], error: null });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('acervoDoBanco', () => {
  it('converte numeric em número e mantém null', () => {
    const i = acervoDoBanco(linha());
    expect(i.preco_compra).toBe(12.9);
    expect(i.fator_locacao_pct).toBe(15);
    expect(i.diametro_cm).toBe(27.5);
    expect(i.volume_l).toBeNull();
    const s = acervoDoBanco(linha({ preco_compra: null, diametro_cm: null }));
    expect(s.preco_compra).toBeNull();
    expect(s.diametro_cm).toBeNull();
  });
});

describe('listarAcervo', () => {
  it('biblioteca: empresa_id nulo, ordem nome e id', async () => {
    respostas = [{ data: [linha()], error: null }];
    const itens = await listarAcervo(null);
    expect(chamadas[0].tabela).toBe('cad_acervo');
    expect(passosDe(0, 'is')).toEqual([['empresa_id', null]]);
    expect(passosDe(0, 'order').map((a) => a[0])).toEqual(['nome', 'id']);
    expect(itens[0].preco_compra).toBe(12.9);
  });

  it('buffet: filtra pela empresa', async () => {
    await listarAcervo('emp1');
    expect(passosDe(0, 'eq')).toEqual([['empresa_id', 'emp1']]);
    expect(passosDe(0, 'is')).toEqual([]);
  });

  it('lê em páginas de 1000 até a última', async () => {
    const cheia = Array.from({ length: 1000 }, (_, k) => linha({ id: `a${k}` }));
    respostas = [{ data: cheia, error: null }, { data: [linha({ id: 'z' })], error: null }];
    expect(await listarAcervo(null)).toHaveLength(1001);
    expect(passosDe(0, 'range')).toEqual([[0, 999]]);
    expect(passosDe(1, 'range')).toEqual([[1000, 1999]]);
  });

  it('lança o erro do banco', async () => {
    respostas = [{ data: null, error: new Error('falhou') }];
    await expect(listarAcervo(null)).rejects.toThrow('falhou');
  });
});

describe('salvarAcervo', () => {
  const dados: DadosDoAcervo = {
    empresa_id: 'emp1', nome: 'Prato raso', subcategoria: 'Pratos e xícaras', preco_compra: 12.9,
    fator_locacao_pct: 15, cor: null, material: null, medidas: null, diametro_cm: null, volume_l: null,
    quantidade: null, foto_caminho: null, preco_base_fonte: null, preco_base_data: null, observacoes: null,
    ativo: true,
  };

  it('novo: insert sem id e sem campos do banco', async () => {
    respostas = [{ data: linha(), error: null }];
    const salvo = await salvarAcervo(dados);
    const [corpo] = passosDe(0, 'insert')[0] as [Record<string, unknown>];
    expect('id' in corpo).toBe(false);
    for (const k of ['versao', 'origem_id', 'origem_versao', 'criado_em', 'atualizado_em']) expect(k in corpo).toBe(false);
    expect(salvo.preco_compra).toBe(12.9);
  });

  it('existente: update por id, sem o id no corpo', async () => {
    respostas = [{ data: linha(), error: null }];
    await salvarAcervo({ ...dados, id: 'a1' });
    const [corpo] = passosDe(0, 'update')[0] as [Record<string, unknown>];
    expect('id' in corpo).toBe(false);
    expect(passosDe(0, 'eq')).toEqual([['id', 'a1']]);
  });

  it('lança o erro do banco', async () => {
    respostas = [{ data: null, error: new Error('negado') }];
    await expect(salvarAcervo(dados)).rejects.toThrow('negado');
  });

  it('update sem linha (PGRST116) vira "Material não encontrado ou sem permissão."', async () => {
    respostas = [{ data: null, error: Object.assign(new Error('0 rows'), { code: 'PGRST116' }) }];
    await expect(salvarAcervo({ ...dados, id: 'a1' })).rejects.toThrow('Material não encontrado ou sem permissão.');
  });
});

describe('pastaDoDono', () => {
  it('buffet usa o id; biblioteca usa regra3', () => {
    expect(pastaDoDono('emp1')).toBe('emp1');
    expect(pastaDoDono(null)).toBe('regra3');
  });
});

describe('enviarFoto', () => {
  it('sobe em <pasta>/<uuid>.<ext> com o contentType do arquivo', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-2222-3333-4444-555555555555');
    const caminho = await enviarFoto('emp1', new File(['x'], 'foto.jpeg', { type: 'image/jpeg' }));
    expect(caminho).toBe('emp1/11111111-2222-3333-4444-555555555555.jpg');
    const [bucket, c, arq, opcoes] = storage.upload.mock.calls[0];
    expect(bucket).toBe(BUCKET_ACERVO);
    expect(c).toBe(caminho);
    expect((arq as File).type).toBe('image/jpeg');
    expect(opcoes).toMatchObject({ contentType: 'image/jpeg', upsert: false });
  });

  it('biblioteca: pasta regra3; png e webp mantêm a extensão', async () => {
    expect(await enviarFoto(null, new File(['x'], 'a', { type: 'image/png' }))).toMatch(/^regra3\/.+\.png$/);
    expect(await enviarFoto(null, new File(['x'], 'a', { type: 'image/webp' }))).toMatch(/^regra3\/.+\.webp$/);
  });

  it('recusa o que não é imagem aceita, sem enviar nada', async () => {
    await expect(enviarFoto('emp1', new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow();
    await expect(enviarFoto('emp1', new File(['x'], 'a.gif', { type: 'image/gif' }))).rejects.toThrow();
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('lança o erro do Storage', async () => {
    storage.upload.mockResolvedValue({ error: new Error('cheio') });
    await expect(enviarFoto('emp1', new File(['x'], 'a', { type: 'image/png' }))).rejects.toThrow('cheio');
  });
});

describe('removerFoto e urlsDasFotos', () => {
  it('removerFoto apaga o caminho do bucket', async () => {
    await removerFoto('emp1/x.jpg');
    expect(storage.remove).toHaveBeenCalledWith(BUCKET_ACERVO, ['emp1/x.jpg']);
  });

  it('removerFoto lança o erro do Storage', async () => {
    storage.remove.mockResolvedValue({ error: new Error('sem acesso') });
    await expect(removerFoto('emp1/x.jpg')).rejects.toThrow('sem acesso');
  });

  it('urlsDasFotos assina por 2 h, sem repetir caminho, e devolve um Map', async () => {
    storage.createSignedUrls.mockResolvedValue({
      data: [{ path: 'emp1/a.jpg', signedUrl: 'https://u/a' }, { path: 'emp1/b.jpg', signedUrl: 'https://u/b' }],
      error: null,
    });
    const m = await urlsDasFotos(['emp1/a.jpg', 'emp1/b.jpg', 'emp1/a.jpg']);
    expect(storage.createSignedUrls).toHaveBeenCalledWith(BUCKET_ACERVO, ['emp1/a.jpg', 'emp1/b.jpg'], 7200);
    expect(m.get('emp1/a.jpg')).toBe('https://u/a');
    expect(m.size).toBe(2);
  });

  it('urlsDasFotos sem caminhos não chama o Storage', async () => {
    expect((await urlsDasFotos([])).size).toBe(0);
    expect(storage.createSignedUrls).not.toHaveBeenCalled();
  });
});

describe('excluirAcervo', () => {
  const item = { id: 'a1', empresa_id: 'emp1', foto_caminho: 'emp1/x.jpg' };

  it('apaga a linha e DEPOIS remove a foto do dono', async () => {
    const ordem: string[] = [];
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    storage.remove.mockImplementation(async () => { ordem.push(`foto (consultas: ${chamadas.length})`); return { error: null }; });
    await excluirAcervo(item);
    expect(passosDe(0, 'delete')).toHaveLength(1);
    expect(passosDe(0, 'select')).toEqual([['id']]);
    expect(respostas).toHaveLength(0); // a resposta do delete já foi consumida antes da remoção
    expect(ordem).toEqual(['foto (consultas: 1)']);
    expect(storage.remove).toHaveBeenCalledWith(BUCKET_ACERVO, ['emp1/x.jpg']);
  });

  it('se a linha não sumiu, lança e não mexe na foto', async () => {
    respostas = [{ data: [], error: null }];
    await expect(excluirAcervo(item)).rejects.toThrow();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('erro do banco: lança e não mexe na foto', async () => {
    respostas = [{ data: null, error: new Error('negado') }];
    await expect(excluirAcervo(item)).rejects.toThrow('negado');
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('sem foto: não chama o Storage', async () => {
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    await excluirAcervo({ ...item, foto_caminho: null });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('foto fora da pasta do dono (cópia da biblioteca) fica intacta', async () => {
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    await excluirAcervo({ ...item, foto_caminho: 'regra3/x.jpg' });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('pasta de outro buffet com prefixo parecido também fica intacta', async () => {
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    await excluirAcervo({ ...item, foto_caminho: 'emp10/x.jpg' });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('linha da biblioteca remove a foto de regra3/', async () => {
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    await excluirAcervo({ id: 'a1', empresa_id: null, foto_caminho: 'regra3/x.jpg' });
    expect(storage.remove).toHaveBeenCalledWith(BUCKET_ACERVO, ['regra3/x.jpg']);
  });

  it('falha ao remover a foto depois de apagar a linha: não lança, avisa no console', async () => {
    respostas = [{ data: [{ id: 'a1' }], error: null }];
    storage.remove.mockResolvedValue({ error: new Error('sem acesso') });
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(excluirAcervo(item)).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(String(aviso.mock.calls[0][0])).toContain('foto');
  });
});
