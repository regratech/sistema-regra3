// O store do cliente fala com as funções do banco da migração do telefone
// único e da exclusão (public.crm_cliente_com_telefone, crm_cliente_exclusao,
// crm_cliente_excluir). O banco não entra no teste: o cliente do Supabase é
// trocado e o que se confere é o nome da função, os argumentos e a tradução
// das recusas para o português da tela.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clienteComTelefone, excluirCliente, importarClientes, oQueSaiComOCliente, salvarCliente,
  TelefoneJaCadastrado,
} from '@/lib/crm-store';
import { donoDoTelefoneNoErro } from '@/lib/telefone-em-uso';

const banco = vi.hoisted(() => ({
  rpc: vi.fn(async (_nome: string, _args?: unknown) => ({ data: null as unknown, error: null as unknown })),
  /** O que a próxima consulta de tabela devolve (insert, update, select). */
  resposta: { data: null as unknown, error: null as unknown },
  remove: vi.fn(async (_caminhos: string[]) => ({ data: null, error: null })),
}));

vi.mock('@/integrations/supabase/client', () => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_alvo, prop) => (prop === 'then'
      ? (ok: (v: unknown) => void, erro: (e: unknown) => void) => Promise.resolve(banco.resposta).then(ok, erro)
      : cadeia),
    apply: () => cadeia(),
  });
  const db = () => ({ from: () => cadeia(), rpc: banco.rpc });
  return {
    db,
    supabase: { rpc: banco.rpc, storage: { from: () => ({ remove: banco.remove }) } },
    cal: db,
  };
});

const aline = { id: 'cli-aline', nome: 'Aline', ativo: true };

beforeEach(() => {
  vi.clearAllMocks();
  banco.resposta = { data: null, error: null };
  banco.rpc.mockImplementation(async () => ({ data: null, error: null }));
  banco.remove.mockImplementation(async () => ({ data: null, error: null }));
});

describe('clienteComTelefone', () => {
  it('pergunta ao banco pela chave, no buffet, ignorando o próprio cliente', async () => {
    banco.rpc.mockImplementation(async () => ({ data: [aline], error: null }));
    await expect(clienteComTelefone('emp-1', '+5511984491012', 'cli-9')).resolves.toEqual(aline);
    expect(banco.rpc).toHaveBeenCalledWith('crm_cliente_com_telefone', {
      _empresa: 'emp-1', _telefone: '+5511984491012', _ignorar: 'cli-9',
    });
  });

  it('ninguém com o número: null', async () => {
    banco.rpc.mockImplementation(async () => ({ data: [], error: null }));
    await expect(clienteComTelefone('emp-1', '(11) 98449-1012')).resolves.toBeNull();
    expect(banco.rpc.mock.calls[0][1]).toMatchObject({ _ignorar: null });
  });

  it('sem número nem vai ao banco', async () => {
    await expect(clienteComTelefone('emp-1', '')).resolves.toBeNull();
    await expect(clienteComTelefone('emp-1', null)).resolves.toBeNull();
    expect(banco.rpc).not.toHaveBeenCalled();
  });
});

describe('salvarCliente: as recusas do banco em português', () => {
  it('o índice único do telefone vira TelefoneJaCadastrado, com quem já tem o número', async () => {
    banco.resposta = {
      data: null,
      error: { code: '23505', message: 'duplicate key value violates unique constraint "uq_dim_cliente_telefone"' },
    };
    banco.rpc.mockImplementation(async () => ({ data: [aline], error: null }));
    const erro = await salvarCliente({ empresa_id: 'emp-1', nome: 'Aline Souza', telefone: '+5511984491012' })
      .catch((e) => e);
    expect(erro).toBeInstanceOf(TelefoneJaCadastrado);
    expect(erro.message).toBe('O número já está no cadastro de Aline.');
    // A tela lê pelo nome do erro, sem depender da classe.
    expect(donoDoTelefoneNoErro(erro)).toEqual(aline);
  });

  it('sem conseguir saber de quem é, a mensagem continua clara', async () => {
    banco.resposta = { data: null, error: { code: '23505', message: 'uq_dim_cliente_telefone' } };
    banco.rpc.mockImplementation(async () => { throw new Error('rede'); });
    const erro = await salvarCliente({ empresa_id: 'emp-1', nome: 'X', telefone: '+5511984491012' }).catch((e) => e);
    expect(donoDoTelefoneNoErro(erro)).toBeNull();
    expect(erro.message).toBe('O número já está no cadastro de outro cliente deste buffet.');
  });

  it('a regra do telefone obrigatório vira uma frase', async () => {
    banco.resposta = {
      data: null,
      error: { code: '23514', message: 'new row for relation "dim_cliente" violates check constraint "dim_cliente_telefone_obrigatorio"' },
    };
    await expect(salvarCliente({ empresa_id: 'emp-1', nome: 'X' }))
      .rejects.toThrow('Informe o WhatsApp do cliente. Sem ele o cadastro não é salvo.');
  });

  it('outra recusa passa como veio', async () => {
    banco.resposta = { data: null, error: { code: '42501', message: 'permission denied' } };
    const erro = await salvarCliente({ empresa_id: 'emp-1', nome: 'X' }).catch((e) => e);
    expect(erro.message).toBe('permission denied');
    expect(donoDoTelefoneNoErro(erro)).toBeUndefined();
  });

  it('o outro 23505 (de outra chave) não vira telefone repetido', async () => {
    banco.resposta = { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "dim_cliente_pkey"' } };
    const erro = await salvarCliente({ empresa_id: 'emp-1', nome: 'X' }).catch((e) => e);
    expect(donoDoTelefoneNoErro(erro)).toBeUndefined();
  });
});

describe('importarClientes', () => {
  it('o número cadastrado entre a conferência e o clique vira uma frase', async () => {
    banco.resposta = { data: null, error: { code: '23505', message: 'uq_dim_cliente_telefone' } };
    await expect(importarClientes('emp-1', [{ nome: 'A', telefone: '+5511984491012' }]))
      .rejects.toThrow('Um dos números acabou de ser cadastrado por outra pessoa. Suba o arquivo de novo para conferir.');
  });
});

describe('excluir cliente', () => {
  it('oQueSaiComOCliente pergunta ao banco', async () => {
    const resposta = {
      nome: 'Aline', pode_excluir: true,
      bloqueios: { negocios: 2, contratos: 0, nps: 0, indicacoes: 0, operacoes: 0, receitas: 0 },
      vai_junto: { contatos: 1, documentos: 0, interacoes: 0, compromissos: 0 },
    };
    banco.rpc.mockImplementation(async () => ({ data: resposta, error: null }));
    await expect(oQueSaiComOCliente('cli-aline')).resolves.toEqual(resposta);
    expect(banco.rpc).toHaveBeenCalledWith('crm_cliente_exclusao', { _id: 'cli-aline' });
  });

  it('excluirCliente exclui pelo banco e tira os arquivos dos documentos do storage', async () => {
    banco.rpc.mockImplementation(async () => ({ data: { documentos: ['emp-1/cli-aline/a.pdf', null, 'emp-1/cli-aline/b.jpg'] }, error: null }));
    await excluirCliente('cli-aline');
    expect(banco.rpc).toHaveBeenCalledWith('crm_cliente_excluir', { _id: 'cli-aline' });
    expect(banco.remove).toHaveBeenCalledWith(['emp-1/cli-aline/a.pdf', 'emp-1/cli-aline/b.jpg']);
  });

  it('sem documento, não mexe no storage', async () => {
    banco.rpc.mockImplementation(async () => ({ data: { documentos: [] }, error: null }));
    await excluirCliente('cli-aline');
    expect(banco.remove).not.toHaveBeenCalled();
  });

  it('o storage falhar não desfaz nem acusa erro: o cliente já saiu', async () => {
    banco.rpc.mockImplementation(async () => ({ data: { documentos: ['a.pdf'] }, error: null }));
    banco.remove.mockImplementation(async () => { throw new Error('rede'); });
    await expect(excluirCliente('cli-aline')).resolves.toBeUndefined();
  });

  it('a recusa do banco chega com a frase dele', async () => {
    banco.rpc.mockImplementation(async () => ({
      data: null,
      error: { code: '23514', message: 'Aline tem 2 negócios. Exclua os negócios antes de excluir o cliente.' },
    }));
    await expect(excluirCliente('cli-aline'))
      .rejects.toThrow('Aline tem 2 negócios. Exclua os negócios antes de excluir o cliente.');
    expect(banco.remove).not.toHaveBeenCalled();
  });
});
