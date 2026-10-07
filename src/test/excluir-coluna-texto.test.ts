// O aviso de excluir uma coluna diz de ONDE ela some, pelo dono dela: a lixeira
// fica no cabeçalho de UM evento, mas a coluna de um pacote some de todos.
import { describe, expect, it } from 'vitest';
import { oQueSomeAoExcluir } from '@/lib/colunas-store';

const base = {
  label: 'Teste colun', evento_id: null, suggested_event_id: null, operacao_tipo_key: null,
  pacote_categoria: null, pacote_subcategoria: null,
};

describe('oQueSomeAoExcluir', () => {
  it.each([
    [{ evento_id: 'ev1' }, 'some da tabela deste evento, só neste buffet'],
    [{ suggested_event_id: 's1' }, 'some deste evento no calendário de todos os buffets'],
    [{ pacote_categoria: 'comemorativas', pacote_subcategoria: 'Principais' }, 'some de todos os eventos e operações do pacote comemorativas / Principais'],
    [{ operacao_tipo_key: 'social' }, 'some de todas as operações deste tipo'],
    [{}, 'some das tabelas de todos os buffets'],
  ])('%o', (dono, onde) => {
    const texto = oQueSomeAoExcluir({ ...base, ...dono });
    expect(texto).toContain(`"Teste colun" ${onde}.`);
    expect(texto).toContain('desative em vez de excluir');
    expect(texto).not.toMatch(/[—–]/);
  });
});
