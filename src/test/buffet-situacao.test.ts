// A frase de excluir buffet e a data em Brasília (src/lib/buffet-situacao.ts).
//
// Pedido do dono (07/10/2026): para excluir um buffet, o admin digita uma
// frase que sempre muda. A frase é "excluir <nome> <número>", o número muda a
// cada abertura, e só a frase exata libera o botão (maiúscula conta; espaço
// nas pontas e espaço repetido não).
//
// O ARQUIVO RODA EM UTC, como permissoes.test.ts: a data do "apaga em" vale no
// fuso de Brasília e, no fuso da máquina do dono, o caso de data passaria sem
// provar nada.
import { describe, it, expect, vi, afterAll, beforeEach } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = process.env.TZ;
  process.env.TZ = 'UTC';
  return antes;
});
afterAll(() => {
  if (fusoDaMaquina === undefined) delete process.env.TZ;
  else process.env.TZ = fusoDaMaquina;
});

const banco = vi.hoisted(() => ({
  rpc: vi.fn(async (_nome: string, _args?: unknown) => ({ data: null as unknown, error: null as unknown })),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({ rpc: (nome: string, args?: unknown) => banco.rpc(nome, args) }),
}));

const {
  diaEmTexto, fraseConfere, gerarFraseDeExclusao, listarSituacaoDosBuffets, previaDaExclusao, ROTULO_SITUACAO,
} = await import('@/lib/buffet-situacao');

beforeEach(() => {
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
});

describe('gerarFraseDeExclusao', () => {
  it('formato: "excluir <nome em minúsculas> <número de 4 dígitos>"', () => {
    expect(gerarFraseDeExclusao('Casa de Arte', () => 0.5)).toBe('excluir casa de arte 5500');
    expect(gerarFraseDeExclusao('Casa de Arte')).toMatch(/^excluir casa de arte \d{4}$/);
  });

  it('o número vai de 1000 a 9999', () => {
    expect(gerarFraseDeExclusao('Buffet', () => 0)).toBe('excluir buffet 1000');
    expect(gerarFraseDeExclusao('Buffet', () => 0.99999999)).toBe('excluir buffet 9999');
    // Mesmo que o sorteio saia do intervalo, o número fica com 4 dígitos.
    expect(gerarFraseDeExclusao('Buffet', () => 1)).toBe('excluir buffet 9999');
    for (let i = 0; i < 200; i += 1) {
      const n = Number(gerarFraseDeExclusao('Buffet').split(' ').pop());
      expect(n).toBeGreaterThanOrEqual(1000);
      expect(n).toBeLessThanOrEqual(9999);
    }
  });

  it('muda com o aleatório: cada abertura tem a sua', () => {
    const a = gerarFraseDeExclusao('Casa de Arte', () => 0.1);
    const b = gerarFraseDeExclusao('Casa de Arte', () => 0.2);
    expect(a).not.toBe(b);
    expect(a).toBe('excluir casa de arte 1900');
    expect(b).toBe('excluir casa de arte 2800');
  });

  it('acento fica; espaços repetidos viram um e as pontas saem', () => {
    expect(gerarFraseDeExclusao('  Buffet   Alegria  da Lúcia ', () => 0)).toBe('excluir buffet alegria da lúcia 1000');
  });

  it('nome longo é cortado em 40 caracteres, sem espaço sobrando no fim', () => {
    const longo = 'Buffet Infantil Mundo Encantado das Festas Inesquecíveis';
    const frase = gerarFraseDeExclusao(longo, () => 0);
    const nome = frase.replace(/^excluir /, '').replace(/ \d{4}$/, '');
    expect(nome.length).toBeLessThanOrEqual(40);
    expect(nome).toBe('buffet infantil mundo encantado das fest');
    // Corte que cai num espaço não deixa espaço duplo antes do número.
    const comEspaco = gerarFraseDeExclusao(`${'a'.repeat(39)} bcd`, () => 0);
    expect(comEspaco).toBe(`excluir ${'a'.repeat(39)} 1000`);
  });

  it('nome vazio ou nulo vira "buffet"', () => {
    expect(gerarFraseDeExclusao('', () => 0)).toBe('excluir buffet 1000');
    expect(gerarFraseDeExclusao('   ', () => 0)).toBe('excluir buffet 1000');
    expect(gerarFraseDeExclusao(null, () => 0)).toBe('excluir buffet 1000');
  });
});

describe('fraseConfere', () => {
  const frase = 'excluir casa de arte 4821';

  it('a frase exata confere', () => {
    expect(fraseConfere('excluir casa de arte 4821', frase)).toBe(true);
  });

  it('espaços nas pontas e repetidos no meio não atrapalham', () => {
    expect(fraseConfere('  excluir casa de arte 4821  ', frase)).toBe(true);
    expect(fraseConfere('excluir  casa   de arte 4821', frase)).toBe(true);
  });

  it('maiúscula conta', () => {
    expect(fraseConfere('Excluir casa de arte 4821', frase)).toBe(false);
    expect(fraseConfere('EXCLUIR CASA DE ARTE 4821', frase)).toBe(false);
  });

  it('outro número, frase pela metade ou vazia não conferem', () => {
    expect(fraseConfere('excluir casa de arte 4822', frase)).toBe(false);
    expect(fraseConfere('excluir casa de arte', frase)).toBe(false);
    expect(fraseConfere('', frase)).toBe(false);
    // Sem frase gerada ainda, nada confere (nem o campo vazio).
    expect(fraseConfere('', '')).toBe(false);
  });
});

describe('diaEmTexto', () => {
  it('é o dia em Brasília, não no fuso do aparelho', () => {
    // 23:59 de 05/11 em Brasília é 02:59 de 06/11 em UTC, o fuso deste arquivo.
    expect(diaEmTexto('2026-11-06T02:59:59.999Z')).toBe('05/11/2026');
    expect(diaEmTexto('2026-11-05T23:59:59.999-03:00')).toBe('05/11/2026');
    expect(diaEmTexto('2026-11-06T03:00:00Z')).toBe('06/11/2026');
  });

  it('sem data ou com data inválida devolve vazio', () => {
    expect(diaEmTexto(null)).toBe('');
    expect(diaEmTexto('')).toBe('');
    expect(diaEmTexto('lixo')).toBe('');
  });
});

describe('leituras do banco', () => {
  it('a lista vem da RPC admin_buffets', async () => {
    const linha = { owner_id: 'o1', nome: 'Casa de Arte', situacao: 'bloqueado' };
    banco.rpc.mockResolvedValue({ data: [linha], error: null });
    expect(await listarSituacaoDosBuffets()).toEqual([linha]);
    expect(banco.rpc).toHaveBeenCalledWith('admin_buffets', undefined);
  });

  it('a prévia vem da RPC admin_buffet_previa_exclusao com p_owner', async () => {
    banco.rpc.mockResolvedValue({ data: { owner_id: 'o1', membros: [] }, error: null });
    expect(await previaDaExclusao('o1')).toEqual({ owner_id: 'o1', membros: [] });
    expect(banco.rpc).toHaveBeenCalledWith('admin_buffet_previa_exclusao', { p_owner: 'o1' });
  });

  it('erro do banco sobe, para a tela mostrar', async () => {
    banco.rpc.mockResolvedValue({ data: null, error: { message: 'Apenas o administrador.' } });
    await expect(listarSituacaoDosBuffets()).rejects.toMatchObject({ message: 'Apenas o administrador.' });
    await expect(previaDaExclusao('o1')).rejects.toMatchObject({ message: 'Apenas o administrador.' });
  });

  it('os rótulos da situação', () => {
    expect(ROTULO_SITUACAO).toEqual({ ativo: 'Ativo', bloqueado: 'Bloqueado', em_exclusao: 'Em exclusão' });
  });
});
