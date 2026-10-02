// Cadastro sempre em dia na TELA (pedido do dono em 29/09/2026: "garanta que
// isso não aconteça mais, faça todos os testes, não apenas com nome mas
// qualquer outro dado de cadastro").
//
// Este teste trava a LISTA DE CHAVES de cada helper de src/lib/cadastro-sync.ts,
// com os sufixos que cada tela usa de verdade. Quem mudar uma chave, ou tirar
// uma do helper por engano, quebra o teste na hora. Quem criar uma tela nova
// que mostra nome de pessoa, cliente ou fornecedor acrescenta a chave lá e aqui.
//
// Também guarda a pessoa que saiu da equipe (ficha inativa): não é oferecida
// para escolher. O registro que já era dela continua mostrando o nome.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import {
  invalidarBuffets, invalidarCliente, invalidarFornecedor, invalidarPessoas,
} from '@/lib/cadastro-sync';
import { opcoesDeResponsavel } from '@/lib/pessoas-para-escolher';

// O banco não entra: a consulta devolve as linhas que o teste escolhe. Cada
// chamada da cadeia (from, select, eq, not, order) fica registrada.
const banco = vi.hoisted(() => ({
  linhas: [] as unknown[],
  chamadas: [] as Array<[string, unknown[]]>,
}));
vi.mock('@/integrations/supabase/client', () => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_alvo, prop) => (prop === 'then'
      ? (ok: (v: unknown) => void, erro: (e: unknown) => void) =>
        Promise.resolve({ data: banco.linhas, error: null }).then(ok, erro)
      : (...args: unknown[]) => { banco.chamadas.push([String(prop), args]); return cadeia(); }),
  });
  const db = () => ({ from: (tabela: string) => { banco.chamadas.push(['from', [tabela]]); return cadeia(); } });
  return { db, cal: db, supabase: {} };
});

const { listarPessoasDoBuffet, listarUsuarios, listarNomesUsuarios } = await import('@/lib/crm-store');

/** Semeia uma consulta já "fresca", para depois provar que ela foi marcada velha. */
const semear = (qc: QueryClient, chaves: unknown[][]) => chaves.forEach((c) => qc.setQueryData(c, []));
const velha = (qc: QueryClient, chave: unknown[]) => qc.getQueryState(chave)?.isInvalidated === true;
const velhas = (qc: QueryClient, chaves: unknown[][]) => chaves.filter((c) => !velha(qc, c));

/**
 * Uma tela montada (um observador) com a consulta dela: devolve quantas vezes
 * ela buscou no banco. É o que separa "busca na hora" de "só marca velha".
 */
async function montada(qc: QueryClient, chave: unknown[]) {
  const buscar = vi.fn(async () => []);
  const obs = new QueryObserver(qc, { queryKey: chave, queryFn: buscar, staleTime: Infinity });
  const parar = obs.subscribe(() => {});
  await vi.waitFor(() => expect(buscar).toHaveBeenCalledTimes(1));
  return { buscar, parar };
}
const esperar = () => new Promise((r) => setTimeout(r, 20));

// As chaves de verdade, com os sufixos de cada tela.
const DE_PESSOAS = [
  ['profile-me', 'u-1'],                                // Meus dados e o menu lateral
  ['membership', 'u-1'],                                // useMembership
  ['members', 'dono-1'],                                // TeamManager e as listas do calendário
  ['admin-all-members'],                                // AdminPage
  ['grupo-usuarios', 'g-1'],                            // UsuariosDoGrupoDialog
  ['admin-owners'],                                     // AdminPage e o seletor do admin
  ['buffet-name', 'u-1'],                               // o rótulo do buffet no menu do membro
  ['crm', 'buffets'],                                   // CrmEscopoContext
  ['admin', 'whatsapp', 'buffets'],                     // WhatsAppAdmin
  ['crm', 'usuarios', 'emp-1'],                         // useUsuarios
  ['crm', 'pessoas-do-buffet', 'emp-1'],                // usePessoasDoBuffet
  ['crm', 'nomes-usuarios', 'todos'],                   // useNomesUsuarios
  ['crm', 'equipe', 'todos'],                           // useEquipe (equipe de evento)
  ['equipe-do-buffet', 'emp-1'],                        // responsável nas operações
  ['crm', 'leads', 'todos'],                            // o funil
  ['crm', 'leads', 'historico', 'lead-1'],              // o histórico (autor e responsável)
  ['crm', 'etapas-lead', 'lead-1'],                     // quem mudou a etapa, na ficha do cliente
  ['crm', 'compromissos', 'degustacao-da-operacao', 'op-1'],
  ['tickets-admin'],                                    // o nome de quem abriu o chamado
  ['operacoes', 'dono-1'],
  ['operacao', 'op-1'],
  ['operacao-acoes', 'op-1'],
  ['operacao-acoes-todas', 'dono-1'],
  ['proximas-acoes', 'self'],                           // o responsável das ações de campanha
  ['evento', 'evt-1'],
  ['workload', 'dono-1'],
  ['my-event-ids', 'Maria'],
];

const DO_CLIENTE = [
  ['crm', 'clientes', 'todos'],
  ['crm', 'clientes', 'emp-1'],                         // ClientePicker
  ['crm', 'clientes', 'telefone', 'emp-1', '11984491012', null], // dono do telefone
  ['crm', 'cliente', 'cli-1'],
  ['crm', 'leads-cliente', 'cli-1'],
  ['operacoes-do-cliente', 'cli-1'],
  ['crm', 'contatos', 'cli-1'],
  ['crm', 'interacoes', 'cli-1'],
  ['crm', 'documentos', 'cli-1'],
  ['crm', 'leads', 'todos'],
  ['crm', 'leads', 'historico', 'lead-1'],
  ['crm', 'leads', 'voltas-da-perda', 'todos'],
  ['crm', 'compromissos', 'periodo', 'todos', 'a', 'b'],
  ['crm', 'escala-do-dia', 'emp-1', '2026-10-10', null],
  ['crm', 'eventos-operacao', 'todos', 'a', 'b'],
  ['operacoes', 'dono-1'],
  ['operacao', 'op-1'],
  ['negocios-fechados', 'emp-1'],
  ['fin', 'receitas', 'emp-1'],
  ['fin', 'receita-da-operacao', 'op-1'],
];

describe('invalidarPessoas: nome, foto, cargo ou perfil de alguém mudou', () => {
  it('marca todas as telas que mostram pessoas', () => {
    const qc = new QueryClient();
    semear(qc, DE_PESSOAS);
    invalidarPessoas(qc);
    expect(velhas(qc, DE_PESSOAS)).toEqual([]);
  });

  it('não encosta em cliente, fornecedor nem financeiro', () => {
    const qc = new QueryClient();
    const fora = [['crm', 'clientes', 'todos'], ['crm', 'fornecedores', 'todos', 'todos'], ['fin', 'receitas', 'emp-1']];
    semear(qc, fora);
    invalidarPessoas(qc);
    expect(fora.filter((c) => velha(qc, c))).toEqual([]);
  });

  it('as listas de pessoas abertas buscam na hora; o detalhe da operação só fica marcado', async () => {
    const qc = new QueryClient();
    const lista = await montada(qc, ['crm', 'pessoas-do-buffet', 'emp-1']);
    const operacao = await montada(qc, ['operacao', 'op-1']);
    invalidarPessoas(qc);
    await vi.waitFor(() => expect(lista.buscar).toHaveBeenCalledTimes(2));
    await esperar();
    // O detalhe da operação vira o formulário dela: refazer por baixo jogaria
    // fora o que está sendo digitado.
    expect(operacao.buscar).toHaveBeenCalledTimes(1);
    expect(velha(qc, ['operacao', 'op-1'])).toBe(true);
    lista.parar(); operacao.parar();
  });
});

describe('invalidarBuffets: o nome do buffet (o do dono em Meus dados)', () => {
  it('marca os seletores de buffet e o rótulo do menu', () => {
    const qc = new QueryClient();
    const chaves = [['crm', 'buffets'], ['admin', 'whatsapp', 'buffets'], ['buffet-name', 'u-1'], ['admin-owners']];
    semear(qc, chaves);
    invalidarBuffets(qc);
    expect(velhas(qc, chaves)).toEqual([]);
  });
});

describe('invalidarCliente: o cadastro de um cliente mudou', () => {
  it('com o id: a ficha dele e todas as telas que mostram o nome', () => {
    const qc = new QueryClient();
    semear(qc, DO_CLIENTE);
    invalidarCliente(qc, 'cli-1');
    expect(velhas(qc, DO_CLIENTE)).toEqual([]);
  });

  it('com o id, a ficha de OUTRO cliente fica como estava', () => {
    const qc = new QueryClient();
    semear(qc, [['crm', 'cliente', 'cli-2'], ['crm', 'contatos', 'cli-2']]);
    invalidarCliente(qc, 'cli-1');
    expect(velha(qc, ['crm', 'cliente', 'cli-2'])).toBe(false);
    expect(velha(qc, ['crm', 'contatos', 'cli-2'])).toBe(false);
  });

  it('sem o id (a importação): a ficha de todos', () => {
    const qc = new QueryClient();
    semear(qc, [['crm', 'cliente', 'cli-1'], ['crm', 'cliente', 'cli-2'], ['crm', 'leads-cliente', 'cli-2']]);
    invalidarCliente(qc);
    expect(velha(qc, ['crm', 'cliente', 'cli-2'])).toBe(true);
    expect(velha(qc, ['crm', 'leads-cliente', 'cli-2'])).toBe(true);
  });

  it('não encosta nas pessoas nem nos fornecedores', () => {
    const qc = new QueryClient();
    const fora = [['crm', 'fornecedores', 'todos', 'todos'], ['crm', 'pessoas-do-buffet', 'emp-1'], ['members', 'dono-1']];
    semear(qc, fora);
    invalidarCliente(qc, 'cli-1');
    expect(fora.filter((c) => velha(qc, c))).toEqual([]);
  });

  it('a lista de clientes aberta busca na hora; a operação e o faturamento só ficam marcados', async () => {
    const qc = new QueryClient();
    const lista = await montada(qc, ['crm', 'clientes', 'emp-1']);
    const operacao = await montada(qc, ['operacao', 'op-1']);
    const receita = await montada(qc, ['fin', 'receita-da-operacao', 'op-1']);
    invalidarCliente(qc, 'cli-novo');
    await vi.waitFor(() => expect(lista.buscar).toHaveBeenCalledTimes(2));
    await esperar();
    // O cliente novo nasce no seletor de cliente da operação e do faturamento:
    // refazer a leitura por baixo reabriria o formulário e perderia a escolha.
    expect(operacao.buscar).toHaveBeenCalledTimes(1);
    expect(receita.buscar).toHaveBeenCalledTimes(1);
    lista.parar(); operacao.parar(); receita.parar();
  });
});

describe('invalidarFornecedor: o cadastro de um fornecedor ou parceiro mudou', () => {
  it('a lista (que também serve o "indicado por") e a agenda, que traz o nome dele', () => {
    const qc = new QueryClient();
    const chaves = [
      ['crm', 'fornecedores', 'todos', 'todos'],
      ['crm', 'fornecedores', 'emp-1', 'parceiro'],
      ['crm', 'compromissos', 'proximos', 'todos'],
      ['crm', 'interacoes', 'forn-1'],
      ['crm', 'documentos', 'forn-1'],
    ];
    semear(qc, chaves);
    invalidarFornecedor(qc, 'forn-1');
    expect(velhas(qc, chaves)).toEqual([]);
  });

  it('não encosta nos clientes', () => {
    const qc = new QueryClient();
    semear(qc, [['crm', 'clientes', 'todos'], ['crm', 'documentos', 'cli-1']]);
    invalidarFornecedor(qc, 'forn-1');
    expect(velha(qc, ['crm', 'clientes', 'todos'])).toBe(false);
    expect(velha(qc, ['crm', 'documentos', 'cli-1'])).toBe(false);
  });
});

describe('pessoa que saiu da equipe: fora da lista de escolha', () => {
  const pessoas = [
    { id: 'u-ana', nome: 'Ana', tem_login: true, ativo: true },
    { id: 'u-bia', nome: 'Bia', tem_login: false, ativo: true },
    { id: 'u-aline', nome: 'Aline', tem_login: false, ativo: false },
  ];

  it('não é oferecida para escolher', () => {
    const opcoes = opcoesDeResponsavel(pessoas);
    expect(opcoes.map((o) => o.label)).toEqual(['Ana', 'Bia (sem acesso)']);
  });

  it('o registro que já era dela continua mostrando o nome, sem deixar escolher de novo', () => {
    const opcoes = opcoesDeResponsavel(pessoas, ['u-aline']);
    expect(opcoes.find((o) => o.value === 'u-aline')).toEqual({
      value: 'u-aline', label: 'Aline (fora da equipe)', disabled: true,
    });
  });

  it('antes da migração (sem a coluna) todo mundo conta como ativo', () => {
    const semColuna = pessoas.map(({ ativo: _ativo, ...p }) => p);
    expect(opcoesDeResponsavel(semColuna)).toHaveLength(3);
  });

  it('id que a lista não conhece não vira opção inventada', () => {
    expect(opcoesDeResponsavel(pessoas, ['u-de-outro-buffet', null, undefined])).toHaveLength(2);
    expect(opcoesDeResponsavel(undefined, ['u-aline'])).toEqual([]);
  });
});

describe('as listas de pessoas do banco e a coluna ativo', () => {
  beforeEach(() => {
    banco.chamadas = [];
    banco.linhas = [
      { id: 'u-ana', nome: 'Ana', perfil: 'comercial', auth_user_id: 'auth-ana', ativo: true },
      { id: 'u-aline', nome: 'Aline', perfil: 'comercial', auth_user_id: null, ativo: false },
      // Saiu da equipe, mas apagar o login falhou: continua com auth_user_id.
      { id: 'u-caio', nome: 'Caio', perfil: 'comercial', auth_user_id: 'auth-caio', ativo: false },
    ];
  });

  const selects = () => banco.chamadas.filter(([m]) => m === 'select').map(([, a]) => a[0]);

  it('pessoas do buffet: todo mundo com a marca, para o registro antigo achar o nome', async () => {
    const lista = await listarPessoasDoBuffet('emp-1');
    expect(lista.map((p) => [p.nome, p.ativo])).toEqual([['Ana', true], ['Aline', false], ['Caio', false]]);
    // E a escolha tira quem saiu.
    expect(opcoesDeResponsavel(lista).map((o) => o.value)).toEqual(['u-ana']);
  });

  it("lê com select('*'): antes da migração a coluna não existe e pedir por ela quebraria a tela", async () => {
    banco.linhas = [{ id: 'u-ana', nome: 'Ana', perfil: 'comercial', auth_user_id: 'auth-ana' }];
    await listarPessoasDoBuffet('emp-1');
    await listarUsuarios('emp-1');
    await listarNomesUsuarios('emp-1');
    expect(selects()).toEqual(['*', '*', '*']);
    expect((await listarPessoasDoBuffet('emp-1'))[0].ativo).toBe(true);
  });

  it('responsável com login (agenda, degustação): quem saiu fica de fora', async () => {
    const lista = await listarUsuarios('emp-1');
    expect(lista).toEqual([{ id: 'u-ana', nome: 'Ana', perfil: 'comercial' }]);
  });

  it('nomes para exibir: quem saiu continua, para os registros antigos', async () => {
    const lista = await listarNomesUsuarios('emp-1');
    expect(lista.map((u) => u.nome)).toEqual(['Ana', 'Aline', 'Caio']);
    expect(lista.find((u) => u.id === 'u-aline')).toMatchObject({ ativo: false, tem_login: false });
  });
});
