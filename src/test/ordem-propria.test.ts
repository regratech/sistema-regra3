// As chamadas da ordem das tabelas de ações (src/lib/ordem-propria.ts).
//
// O que importa: o nome e os argumentos de cada RPC batem com a migração
// 20261006120000; o erro do banco sobe (não é engolido); o banco sem a
// migração vira uma frase de tela, e a lista das marcas, no banco antigo, é
// vazia para a tela funcionar como antes.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({
  rpc: vi.fn(async (_nome: string, _args: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: null, error: null })),
  leitura: { data: [] as unknown[] | null, error: null as unknown },
  filtros: [] as Array<{ tabela: string; colunas: string; coluna: string; valor: string }>,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({
    rpc: (nome: string, args: unknown) => banco.rpc(nome, args),
    from: (tabela: string) => ({
      select: (colunas: string) => ({
        eq: async (coluna: string, valor: string) => {
          banco.filtros.push({ tabela, colunas, coluna, valor });
          return banco.leitura;
        },
      }),
    }),
  }),
}));

import {
  FALTA_ATUALIZAR_O_BANCO, listarBlocosComOrdemPropria, ordenarBlocoEvento, ordenarBlocoOperacao,
  propagarOrdemPacote, propagarOrdemSugestao, propagarOrdemTipoOperacao,
  voltarOrdemPadraoEvento, voltarOrdemPadraoOperacao,
} from '@/lib/ordem-propria';

beforeEach(() => {
  banco.rpc.mockReset();
  banco.rpc.mockResolvedValue({ data: null, error: null });
  banco.leitura = { data: [], error: null };
  banco.filtros = [];
});

describe('as RPCs da ordem das ações', () => {
  it('ordenar etapa do evento: ids na ordem nova, coluna e direção do cabeçalho', async () => {
    await ordenarBlocoEvento('ev1', 'Produção de fotos', ['a2', 'a1'], 'data', 'desc');
    expect(banco.rpc).toHaveBeenCalledWith('ordenar_bloco_evento', {
      _event_id: 'ev1', _bloco: 'Produção de fotos', _ids: ['a2', 'a1'], _coluna: 'data', _direcao: 'desc',
    });
  });

  it('do arrastar e do diálogo vêm sem coluna: o banco recebe nulo', async () => {
    await ordenarBlocoEvento('ev1', 'Posts', ['a1']);
    expect(banco.rpc).toHaveBeenCalledWith('ordenar_bloco_evento', {
      _event_id: 'ev1', _bloco: 'Posts', _ids: ['a1'], _coluna: null, _direcao: null,
    });
    await ordenarBlocoOperacao('op1', 'Recepção', ['x', 'y']);
    expect(banco.rpc).toHaveBeenLastCalledWith('ordenar_bloco_operacao', {
      _operacao_id: 'op1', _bloco: 'Recepção', _ids: ['x', 'y'], _coluna: null, _direcao: null,
    });
  });

  it('voltar à ordem do admin, no evento e na operação', async () => {
    await voltarOrdemPadraoEvento('ev1', 'Posts');
    expect(banco.rpc).toHaveBeenLastCalledWith('voltar_ordem_padrao_evento', { _event_id: 'ev1', _bloco: 'Posts' });
    await voltarOrdemPadraoOperacao('op1', 'Recepção');
    expect(banco.rpc).toHaveBeenLastCalledWith('voltar_ordem_padrao_operacao', { _operacao_id: 'op1', _bloco: 'Recepção' });
  });

  it('as propagações devolvem quantos receberam', async () => {
    banco.rpc.mockResolvedValueOnce({ data: 7, error: null });
    expect(await propagarOrdemSugestao('s1')).toBe(7);
    expect(banco.rpc).toHaveBeenLastCalledWith('propagar_ordem_sugestao', { _sugestao_id: 's1' });

    banco.rpc.mockResolvedValueOnce({ data: 3, error: null });
    expect(await propagarOrdemPacote('relacionamento', 'Degustação coletiva')).toBe(3);
    expect(banco.rpc).toHaveBeenLastCalledWith('propagar_ordem_pacote', {
      _categoria: 'relacionamento', _subcategoria: 'Degustação coletiva',
    });

    banco.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await propagarOrdemTipoOperacao('casamento')).toBe(0);
    expect(banco.rpc).toHaveBeenLastCalledWith('propagar_ordem_tipo_operacao', { _tipo: 'casamento' });
  });

  it('o erro do banco sobe como veio', async () => {
    const recusa = { code: '42501', message: 'Sem permissão para ordenar este calendário' };
    banco.rpc.mockResolvedValueOnce({ data: null, error: recusa });
    await expect(ordenarBlocoEvento('ev1', 'Posts', ['a1'])).rejects.toBe(recusa);
    banco.rpc.mockResolvedValueOnce({ data: null, error: recusa });
    await expect(propagarOrdemPacote('a', 'b')).rejects.toBe(recusa);
  });

  it('banco sem a migração (PGRST202 ou 42883): a frase de tela', async () => {
    for (const code of ['PGRST202', '42883']) {
      banco.rpc.mockResolvedValueOnce({ data: null, error: { code, message: 'Could not find the function' } });
      await expect(ordenarBlocoOperacao('op1', 'Recepção', [])).rejects.toThrow(FALTA_ATUALIZAR_O_BANCO);
    }
    expect(FALTA_ATUALIZAR_O_BANCO).toBe('Falta aplicar a atualização do banco para a ordenação.');
  });
});

describe('as etapas com ordem própria', () => {
  it('lê do evento ou da operação e devolve por etapa', async () => {
    banco.leitura = {
      data: [
        { bloco: 'Posts', coluna: 'data', direcao: 'desc' },
        { bloco: 'Produção de fotos', coluna: null, direcao: null },
      ],
      error: null,
    };
    const marcas = await listarBlocosComOrdemPropria({ eventId: 'ev1' });
    expect(banco.filtros[0]).toEqual({ tabela: 'ordem_propria', colunas: 'bloco, coluna, direcao', coluna: 'event_id', valor: 'ev1' });
    expect(marcas.get('Posts')).toEqual({ coluna: 'data', direcao: 'desc' });
    expect(marcas.get('Produção de fotos')).toEqual({ coluna: null, direcao: null });
    expect(marcas.has('E-mail MKT')).toBe(false);

    await listarBlocosComOrdemPropria({ operacaoId: 'op1' });
    expect(banco.filtros[1]).toMatchObject({ coluna: 'operacao_id', valor: 'op1' });
  });

  it('banco sem a tabela (42P01 ou PGRST205): nenhuma marca, e a tela segue', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      banco.leitura = { data: null, error: { code, message: 'relation does not exist' } };
      const marcas = await listarBlocosComOrdemPropria({ eventId: 'ev1' });
      expect(marcas.size).toBe(0);
    }
  });

  it('outro erro na leitura sobe', async () => {
    const falha = { code: '57014', message: 'canceling statement due to statement timeout' };
    banco.leitura = { data: null, error: falha };
    await expect(listarBlocosComOrdemPropria({ eventId: 'ev1' })).rejects.toBe(falha);
  });
});
