// As funções de login do admin para o buffet inteiro (pedido do dono de
// 07/10/2026, Configurações, Usuários): bloquear, ativar, excluir e desfazer
// (situacao-buffet) e a rotina que apaga de vez os buffets vencidos
// (apagar-buffets-vencidos), mais o módulo que as duas dividem
// (supabase/functions/_shared/conta-admin.ts).
//
// O que se prova, sem rede e sem banco:
//   1. o módulo: o token do Authorization, quem é admin, o ban e o tirar ban
//      (a conta que não existe conta como feita), a tabela de status por
//      código e a recusa das RPCs como resposta HTTP;
//   2. situacao-buffet: só o admin; excluir exige a confirmação; o banco muda
//      ANTES do Auth; quem chama nunca é banido; a falha do ban vira aviso;
//      ativar e desfazer só liberam a lista que o banco devolveu;
//   3. apagar-buffets-vencidos: a porta (segredo do Vault pela RPC, ou admin só
//      no ensaio), no máximo 5 por rodada, o ensaio sem tocar em arquivo nem
//      conta, os arquivos listados descendo nas pastas e apagados de 100 em
//      100, a pasta da raiz nunca, a conta que já sumiu conta como apagada, e o
//      fechamento só quando tudo deu certo;
//   4. o texto: sem travessão, sem o endereço do provedor de e-mail, o
//      config.toml e o roteiro do agendador.
//
// O molde é o de guru.test.ts e whatsapp-funcao-falsa.ts: o arquivo da função
// é transpilado com o TypeScript do projeto, sem os imports `jsr:`, com um
// `Deno` de mentira e o módulo compartilhado de verdade no lugar do import. O
// cliente do Supabase é um falso que anota cada chamada, na ordem.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as contaAdmin from '../../supabase/functions/_shared/conta-admin';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');

// ── Ids de mentira (precisam ter cara de uuid) ────────────────────────────

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001';
const DONO = 'dddddddd-0000-4000-8000-000000000002';
const OUTRO = 'eeeeeeee-0000-4000-8000-000000000003';
const MEMBRO_1 = '11111111-0000-4000-8000-000000000004';
const MEMBRO_2 = '22222222-0000-4000-8000-000000000005';
const EMPRESA = 'cccccccc-0000-4000-8000-000000000006';
const BUFFET_2 = 'bbbbbbbb-0000-4000-8000-000000000007';

// ── O cliente falso ───────────────────────────────────────────────────────

type Linha = Record<string, unknown>;
interface Res { data?: unknown; error?: unknown }
interface Chamada { alvo: string; args: unknown[] }

interface Cenario {
  /** Token do Authorization para o id da conta que ele representa. */
  tokens?: Record<string, string>;
  admins?: string[];
  rolesFalha?: boolean;
  rpc?: Record<string, (args: Linha) => Res>;
  /** Contas cujo updateUserById falha (erro que não é 404). */
  banFalha?: string[];
  /** Contas que o Auth já não conhece (404). */
  semConta?: string[];
  deleteFalha?: string[];
  /** Arquivos por área: caminhos inteiros. */
  arquivos?: Record<string, string[]>;
  semBucket?: string[];
  removeFalha?: string[];
}

function clienteFalso(c: Cenario) {
  const log: Chamada[] = [];
  const anota = (alvo: string, ...args: unknown[]) => log.push({ alvo, args });
  const arquivos: Record<string, string[]> = structuredClone(c.arquivos ?? {});

  const tabela = (nome: string) => {
    const filtros: Array<[string, unknown]> = [];
    const responder = (): Res => {
      anota(`from ${nome}`, filtros);
      const eq = (col: string) => filtros.find((f) => f[0] === col)?.[1];
      if (nome === 'user_roles') {
        if (c.rolesFalha) return { data: null, error: { message: 'sem leitura' } };
        const admin = (c.admins ?? []).includes(String(eq('user_id'))) && eq('role') === 'admin';
        return { data: admin ? [{ role: 'admin' }] : [], error: null };
      }
      throw new Error(`a função não devia abrir a tabela ${nome}`);
    };
    const b = {
      select: () => b,
      eq: (col: string, v: unknown) => { filtros.push([col, v]); return b; },
      maybeSingle: () => Promise.resolve().then(responder),
      then: (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(responder).then(ok, ko),
    };
    return b;
  };

  const resposta = (id: string, falhas?: string[]): Res => {
    if ((c.semConta ?? []).includes(id)) return { data: null, error: { status: 404, code: 'user_not_found', message: 'User not found' } };
    if ((falhas ?? []).includes(id)) return { data: null, error: { status: 500, message: 'falhou' } };
    return { data: { user: { id } }, error: null };
  };

  const cliente = {
    schema: (s: string) => {
      if (s !== 'calendario') throw new Error(`schema inesperado: ${s}`);
      return {
        from: tabela,
        rpc: async (nome: string, args?: Linha) => {
          anota(`rpc ${nome}`, args ?? {});
          const f = c.rpc?.[nome];
          if (!f) throw new Error(`rpc inesperada: ${nome}`);
          return f(args ?? {});
        },
      };
    },
    auth: {
      getUser: async (token: string) => {
        anota('getUser');
        const id = c.tokens?.[token];
        return id ? { data: { user: { id } }, error: null } : { data: { user: null }, error: { status: 401, message: 'invalid JWT' } };
      },
      admin: {
        updateUserById: async (id: string, attrs: Linha) => {
          anota('updateUserById', id, attrs);
          return resposta(id, c.banFalha);
        },
        deleteUser: async (id: string) => {
          anota('deleteUser', id);
          return resposta(id, c.deleteFalha);
        },
      },
    },
    storage: {
      from: (bucket: string) => ({
        list: async (pasta: string, opcoes: { limit: number; offset: number }) => {
          anota('list', bucket, pasta);
          if ((c.semBucket ?? []).includes(bucket)) {
            return { data: null, error: { status: 400, statusCode: '404', message: 'Bucket not found' } };
          }
          const base = pasta ? `${pasta}/` : '';
          const vistos = new Set<string>();
          const itens: Array<{ name: string; id: string | null }> = [];
          for (const caminho of [...(arquivos[bucket] ?? [])].sort()) {
            if (!caminho.startsWith(base)) continue;
            const partes = caminho.slice(base.length).split('/');
            if (vistos.has(partes[0])) continue;
            vistos.add(partes[0]);
            itens.push({ name: partes[0], id: partes.length > 1 ? null : `id-${caminho}` });
          }
          return { data: itens.slice(opcoes.offset, opcoes.offset + opcoes.limit), error: null };
        },
        remove: async (caminhos: string[]) => {
          anota('remove', bucket, caminhos.length);
          if ((c.removeFalha ?? []).includes(bucket)) return { data: null, error: { status: 500, message: 'falhou' } };
          arquivos[bucket] = (arquivos[bucket] ?? []).filter((a) => !caminhos.includes(a));
          return { data: caminhos.map((name) => ({ name })), error: null };
        },
      }),
    },
  };
  return { cliente, log, arquivos };
}

// ── O carregador da função ────────────────────────────────────────────────

type Porta = (req: Request) => Promise<Response>;

function carregar(funcao: string, cliente: unknown): Porta {
  const fonte = ler(`supabase/functions/${funcao}/index.ts`);
  const modulos: Record<string, Record<string, unknown>> = { '../_shared/conta-admin.ts': contaAdmin };
  const injetados: Record<string, unknown> = {};
  for (const m of fonte.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"(\.\.\/_shared\/[^"]+)";/gm)) {
    const mod = modulos[m[2]];
    if (!mod) throw new Error(`o teste não conhece ${m[2]}`);
    for (const parte of m[1].split(',')) {
      const nome = parte.trim();
      if (!nome || nome.startsWith('type ')) continue;
      if (!(nome in mod)) throw new Error(`${nome} não é exportado por ${m[2]}`);
      injetados[nome] = mod[nome];
    }
  }
  const semImports = fonte.replace(/^import\s[\s\S]*?["'];[ \t]*$/gm, '');
  const js = ts.transpileModule(semImports, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace(/^export \{\};?\s*$/m, '');
  let porta: Porta | null = null;
  const env: Record<string, string> = { SUPABASE_URL: 'https://projeto.teste', SUPABASE_SERVICE_ROLE_KEY: 'chave' };
  const deno = { env: { get: (n: string) => env[n] }, serve: (h: Porta) => { porta = h; } };
  const nomes = Object.keys(injetados);
  new Function('Deno', 'createClient', ...nomes, js)(deno, () => cliente, ...nomes.map((n) => injetados[n]));
  if (!porta) throw new Error('a função não registrou a porta');
  return porta;
}

function pedido(corpo: unknown, cabecalhos: Record<string, string> = {}, metodo = 'POST') {
  return new Request('https://funcoes.teste/functions/v1/x', {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...cabecalhos },
    body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
  });
}

const comToken = (token: string) => ({ Authorization: `Bearer ${token}` });
const alvos = (log: Chamada[], alvo: string) => log.filter((l) => l.alvo === alvo);

// ═════════════════════════════════════════════════════════════════════════
// 1. O módulo compartilhado
// ═════════════════════════════════════════════════════════════════════════

describe('conta-admin: peças puras', () => {
  it('o token só sai de um Authorization com Bearer', () => {
    const req = (v?: string) => new Request('https://x.teste', v === undefined ? {} : { headers: { Authorization: v } });
    expect(contaAdmin.tokenDoPedido(req('Bearer abc.def'))).toBe('abc.def');
    expect(contaAdmin.tokenDoPedido(req('bearer   abc  '))).toBe('abc');
    expect(contaAdmin.tokenDoPedido(req('abc'))).toBe('');
    expect(contaAdmin.tokenDoPedido(req('Bearer '))).toBe('');
    expect(contaAdmin.tokenDoPedido(req())).toBe('');
  });

  it('o ban longo é de cem anos e o cors deixa passar o que a tela manda', () => {
    expect(contaAdmin.BAN_LONGO).toBe('876000h');
    expect(contaAdmin.cors['Access-Control-Allow-Headers']).toBe('authorization, x-client-info, apikey, content-type');
  });

  it('a tabela de status é a da SPEC, código por código', () => {
    expect(contaAdmin.STATUS_DO_CODIGO).toEqual({
      nao_encontrado: 404,
      nao_admin: 403, sem_permissao: 403, conta_bloqueada: 403, protegido_admin: 403, protegido_voce: 403,
      em_exclusao: 409, nao_esta_em_exclusao: 409, ja_apagando: 409, tem_whatsapp: 409, sem_login: 409,
      buffet_bloqueado: 409, ja_tem_login: 409, conta_existe: 409,
      acao_invalida: 400, falta_confirmar: 400, sem_email: 400, pedido_invalido: 400,
    });
  });

  it('a recusa da RPC vira o corpo que a tela lê, com o status do código', async () => {
    expect(contaAdmin.respostaDaRpc({ ok: true })).toBeNull();
    const r = contaAdmin.respostaDaRpc({ ok: false, codigo: 'protegido_admin', mensagem: 'O buffet do administrador não pode ser bloqueado nem excluído.' })!;
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'O buffet do administrador não pode ser bloqueado nem excluído.', codigo: 'protegido_admin' });
    expect(contaAdmin.respostaDaRpc({ ok: false, codigo: 'codigo_novo', mensagem: 'x' })!.status).toBe(400);
    const semCodigo = contaAdmin.respostaDaRpc({ ok: false })!;
    expect(semCodigo.status).toBe(500);
    expect(await semCodigo.json()).toEqual({ error: 'Não foi possível concluir agora. Tente de novo.', codigo: 'erro_banco' });
  });

  it('só um objeto com ok booleano é resposta de RPC', () => {
    expect(contaAdmin.resultadoDaRpc({ ok: false, codigo: 'x' })).toEqual({ ok: false, codigo: 'x' });
    expect(contaAdmin.resultadoDaRpc(null)).toBeNull();
    expect(contaAdmin.resultadoDaRpc([{ ok: true }])).toBeNull();
    expect(contaAdmin.resultadoDaRpc({ ok: 'true' })).toBeNull();
  });

  it('uuid e lista de ids: só ids válidos, sem repetir', () => {
    expect(contaAdmin.ehUuid(DONO)).toBe(true);
    expect(contaAdmin.ehUuid('abc')).toBe(false);
    expect(contaAdmin.ehUuid(null)).toBe(false);
    expect(contaAdmin.idsUnicos([DONO, 'x', null, DONO, MEMBRO_1])).toEqual([DONO, MEMBRO_1]);
    expect(contaAdmin.idsUnicos('nada')).toEqual([]);
  });

  it('conta repetida no convite e conta que não existe no Auth', () => {
    expect(contaAdmin.contaJaExiste({ code: 'email_exists', message: '' })).toBe(true);
    expect(contaAdmin.contaJaExiste({ message: 'A user with this email address has already been registered' })).toBe(true);
    expect(contaAdmin.contaJaExiste({ message: 'Email rate limit exceeded' })).toBe(false);
    expect(contaAdmin.contaNaoExiste({ status: 404 })).toBe(true);
    expect(contaAdmin.contaNaoExiste({ code: 'user_not_found' })).toBe(true);
    expect(contaAdmin.contaNaoExiste({ status: 500 })).toBe(false);
    expect(contaAdmin.contaNaoExiste(null)).toBe(false);
  });

  it('o endereço do convite: https do app respeitado, tipo e origem forçados, o resto cai no padrão', () => {
    const app = 'https://regramais.regra3.com.br/';
    expect(contaAdmin.enderecoDoConvite(app, undefined))
      .toBe('https://regramais.regra3.com.br/redefinir-senha?tipo=convite&origem=convite_usuario');
    expect(contaAdmin.enderecoDoConvite(app, 'http://localhost:8081/redefinir-senha'))
      .toBe('https://regramais.regra3.com.br/redefinir-senha?tipo=convite&origem=convite_usuario');
    const pedido = new URL(contaAdmin.enderecoDoConvite(app, 'https://outro.regra3.com.br/redefinir-senha?tipo=recuperacao'));
    expect(pedido.origin).toBe('https://outro.regra3.com.br');
    expect(pedido.searchParams.get('tipo')).toBe('convite');
    expect(pedido.searchParams.get('origem')).toBe('convite_usuario');
    expect(contaAdmin.enderecoDoConvite(app, 'https://')).toContain('regramais.regra3.com.br/redefinir-senha');
  });

  it('o log de erro leva código e mensagem curtos, nunca o details', () => {
    const texto = contaAdmin.paraOLog({ code: '23503', message: 'viola a chave', details: 'Key (email)=(x@y.com)' });
    expect(texto).toContain('23503');
    expect(texto).not.toContain('x@y.com');
    expect(contaAdmin.paraOLog('x'.repeat(500)).length).toBe(200);
  });
});

describe('conta-admin: quem chama, admin e ban', () => {
  it('quemChama: sem token e com token recusado é null, sem chamar o Auth à toa', async () => {
    const { cliente, log } = clienteFalso({ tokens: { bom: ADMIN } });
    const sem = new Request('https://x.teste');
    expect(await contaAdmin.quemChama(cliente as never, sem)).toBeNull();
    expect(alvos(log, 'getUser')).toHaveLength(0);
    expect(await contaAdmin.quemChama(cliente as never, new Request('https://x.teste', { headers: comToken('ruim') }))).toBeNull();
    expect(await contaAdmin.quemChama(cliente as never, new Request('https://x.teste', { headers: comToken('bom') }))).toEqual({ id: ADMIN });
  });

  it('ehAdmin olha a linha admin de user_roles e lança quando a consulta falha', async () => {
    const { cliente } = clienteFalso({ admins: [ADMIN] });
    expect(await contaAdmin.ehAdmin(cliente as never, ADMIN)).toBe(true);
    expect(await contaAdmin.ehAdmin(cliente as never, DONO)).toBe(false);
    const quebrado = clienteFalso({ rolesFalha: true }).cliente;
    await expect(contaAdmin.ehAdmin(quebrado as never, ADMIN)).rejects.toThrow();
  });

  it('banir usa o ban longo, uma vez por conta; a que não existe conta como feita', async () => {
    const { cliente, log } = clienteFalso({ semConta: [MEMBRO_1], banFalha: [MEMBRO_2] });
    const falhas = await contaAdmin.banir(cliente as never, [DONO, MEMBRO_1, MEMBRO_2, DONO, 'lixo']);
    expect(falhas).toEqual([MEMBRO_2]);
    const bans = alvos(log, 'updateUserById');
    expect(bans.map((b) => b.args[0])).toEqual([DONO, MEMBRO_1, MEMBRO_2]);
    for (const b of bans) expect(b.args[1]).toEqual({ ban_duration: '876000h' });
  });

  it('desbanir usa "none"', async () => {
    const { cliente, log } = clienteFalso({});
    expect(await contaAdmin.desbanir(cliente as never, [DONO])).toEqual([]);
    expect(alvos(log, 'updateUserById')[0].args).toEqual([DONO, { ban_duration: 'none' }]);
  });
});

// ═════════════════════════════════════════════════════════════════════════
// 2. situacao-buffet
// ═════════════════════════════════════════════════════════════════════════

describe('situacao-buffet', () => {
  const definir = (resposta: Linha) => ({ buffet_definir_situacao: () => ({ data: resposta, error: null }) });
  const sucesso = (extra: Linha = {}) => ({
    ok: true, owner_id: DONO, situacao_antes: 'ativo', situacao: 'bloqueado', apagar_em: null,
    ja_estava: false, contas_para_banir: [DONO, MEMBRO_1], contas_para_liberar: [], ...extra,
  });
  const base = (extra: Partial<Cenario> = {}): Cenario => ({
    tokens: { admin: ADMIN, dono: DONO }, admins: [ADMIN], rpc: definir(sucesso()), ...extra,
  });

  it('OPTIONS responde o cors e outro método é recusado', async () => {
    const porta = carregar('situacao-buffet', clienteFalso(base()).cliente);
    const op = await porta(new Request('https://x.teste', { method: 'OPTIONS' }));
    expect(op.headers.get('Access-Control-Allow-Headers')).toBe('authorization, x-client-info, apikey, content-type');
    expect((await porta(pedido(null, {}, 'GET'))).status).toBe(405);
  });

  it('sem token: 401 nao_autenticado', async () => {
    const r = await carregar('situacao-buffet', clienteFalso(base()).cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }));
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: 'Não autenticado.', codigo: 'nao_autenticado' });
  });

  it('corpo inválido: 400 pedido_invalido', async () => {
    const porta = carregar('situacao-buffet', clienteFalso(base()).cliente);
    for (const corpo of ['{x', { owner_id: 'abc', acao: 'bloquear' }, { owner_id: DONO }, [1]]) {
      const r = await porta(pedido(corpo, comToken('admin')));
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(await r.json()).toEqual({ error: 'Pedido inválido.', codigo: 'pedido_invalido' });
    }
  });

  it('quem não é admin leva 403 apenas_admin e o banco nem é chamado', async () => {
    const { cliente, log } = clienteFalso(base());
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: OUTRO, acao: 'bloquear' }, comToken('dono')));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'Apenas o administrador pode fazer isso.', codigo: 'apenas_admin' });
    expect(log.some((l) => l.alvo.startsWith('rpc'))).toBe(false);
  });

  it('ação desconhecida e excluir sem confirmar são recusados antes do banco', async () => {
    const { cliente, log } = clienteFalso(base());
    const porta = carregar('situacao-buffet', cliente);
    const r1 = await porta(pedido({ owner_id: DONO, acao: 'apagar' }, comToken('admin')));
    expect(r1.status).toBe(400);
    expect(await r1.json()).toEqual({ error: 'Ação desconhecida.', codigo: 'acao_invalida' });
    for (const confirmar of [undefined, false, 'true']) {
      const r2 = await porta(pedido({ owner_id: DONO, acao: 'excluir', confirmar }, comToken('admin')));
      expect(r2.status).toBe(400);
      expect(await r2.json()).toEqual({ error: 'Confirme a exclusão.', codigo: 'falta_confirmar' });
    }
    expect(log.some((l) => l.alvo.startsWith('rpc'))).toBe(false);
  });

  it('bloquear: o banco muda ANTES do Auth e as contas da lista levam o ban longo', async () => {
    const { cliente, log } = clienteFalso(base());
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ok: true, owner_id: DONO, situacao: 'bloqueado', apagar_em: null, ja_estava: false, contas_afetadas: 2, aviso: null,
    });
    const rpc = alvos(log, 'rpc buffet_definir_situacao');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args[0]).toEqual({ p_owner: DONO, p_acao: 'bloquear', p_por: ADMIN });
    const posRpc = log.indexOf(rpc[0]);
    const bans = alvos(log, 'updateUserById');
    expect(bans.map((b) => b.args)).toEqual([[DONO, { ban_duration: '876000h' }], [MEMBRO_1, { ban_duration: '876000h' }]]);
    for (const b of bans) expect(log.indexOf(b)).toBeGreaterThan(posRpc);
  });

  it('quem chama nunca leva ban, mesmo se vier na lista', async () => {
    const { cliente, log } = clienteFalso(base({ rpc: definir(sucesso({ contas_para_banir: [DONO, ADMIN] })) }));
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
    expect((await r.json()).contas_afetadas).toBe(1);
    expect(alvos(log, 'updateUserById').map((b) => b.args[0])).toEqual([DONO]);
  });

  it('o ban que falha vira aviso, e o pedido repetido (ja_estava) tenta o ban de novo', async () => {
    const { cliente } = clienteFalso(base({ banFalha: [MEMBRO_1] }));
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.contas_afetadas).toBe(1);
    expect(corpo.aviso).toBe('O buffet foi bloqueado, mas algumas contas ainda conseguem renovar o login. Tente de novo.');

    const repetido = clienteFalso(base({ rpc: definir(sucesso({ situacao_antes: 'bloqueado', ja_estava: true })) }));
    const r2 = await carregar('situacao-buffet', repetido.cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
    expect((await r2.json()).ja_estava).toBe(true);
    expect(alvos(repetido.log, 'updateUserById')).toHaveLength(2);
  });

  it('excluir com confirmação: bane a lista e devolve a data de apagar', async () => {
    const apagarEm = '2026-11-06T15:00:00+00:00';
    const { cliente, log } = clienteFalso(base({
      rpc: definir(sucesso({ situacao: 'em_exclusao', apagar_em: apagarEm, contas_para_banir: [DONO] })),
    }));
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'excluir', confirmar: true }, comToken('admin')));
    const corpo = await r.json();
    expect(corpo.situacao).toBe('em_exclusao');
    expect(corpo.apagar_em).toBe(apagarEm);
    expect(alvos(log, 'rpc buffet_definir_situacao')[0].args[0]).toEqual({ p_owner: DONO, p_acao: 'excluir', p_por: ADMIN });
    expect(alvos(log, 'updateUserById').map((b) => b.args)).toEqual([[DONO, { ban_duration: '876000h' }]]);
  });

  it('ativar e desfazer tiram o ban só de quem o banco liberou', async () => {
    for (const acao of ['ativar', 'desfazer_exclusao']) {
      const { cliente, log } = clienteFalso(base({
        rpc: definir(sucesso({ situacao: 'ativo', contas_para_banir: [], contas_para_liberar: [DONO] })),
      }));
      const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao }, comToken('admin')));
      const corpo = await r.json();
      expect(corpo, acao).toMatchObject({ ok: true, situacao: 'ativo', contas_afetadas: 1, aviso: null });
      expect(alvos(log, 'updateUserById').map((b) => b.args)).toEqual([[DONO, { ban_duration: 'none' }]]);
    }
  });

  it('o tirar ban que falha vira o aviso da ativação', async () => {
    const { cliente } = clienteFalso(base({
      banFalha: [DONO],
      rpc: definir(sucesso({ situacao: 'ativo', contas_para_banir: [], contas_para_liberar: [DONO] })),
    }));
    const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'ativar' }, comToken('admin')));
    expect((await r.json()).aviso).toBe('O buffet foi ativado, mas algumas contas continuam sem conseguir entrar. Tente ativar de novo.');
  });

  it('a recusa da regra chega à tela com o status do código e o Auth não é tocado', async () => {
    const casos: Array<[string, string, number]> = [
      ['protegido_admin', 'O buffet do administrador não pode ser bloqueado nem excluído.', 403],
      ['protegido_voce', 'Você não pode bloquear nem excluir a sua própria conta.', 403],
      ['em_exclusao', 'Este buffet está em exclusão. Use Desfazer para trazê-lo de volta.', 409],
      ['tem_whatsapp', 'Este buffet tem um número de WhatsApp. Apague o número antes de excluir o buffet.', 409],
      ['ja_apagando', 'Os dados deste buffet já estão sendo apagados. Não dá mais para desfazer.', 409],
      ['nao_encontrado', 'Buffet não encontrado.', 404],
    ];
    for (const [codigo, mensagem, status] of casos) {
      const { cliente, log } = clienteFalso(base({ rpc: definir({ ok: false, codigo, mensagem }) }));
      const r = await carregar('situacao-buffet', cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
      expect(r.status, codigo).toBe(status);
      expect(await r.json()).toEqual({ error: mensagem, codigo });
      expect(alvos(log, 'updateUserById')).toHaveLength(0);
    }
  });

  it('erro do banco (RPC, resposta fora do formato ou papel ilegível): 500 erro_banco', async () => {
    const cenarios: Cenario[] = [
      base({ rpc: { buffet_definir_situacao: () => ({ data: null, error: { message: 'x' } }) } }),
      base({ rpc: { buffet_definir_situacao: () => ({ data: 'ok', error: null }) } }),
      base({ rolesFalha: true }),
    ];
    for (const c of cenarios) {
      const r = await carregar('situacao-buffet', clienteFalso(c).cliente)(pedido({ owner_id: DONO, acao: 'bloquear' }, comToken('admin')));
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ error: 'Não foi possível concluir agora. Tente de novo.', codigo: 'erro_banco' });
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════
// 3. apagar-buffets-vencidos
// ═════════════════════════════════════════════════════════════════════════

describe('apagar-buffets-vencidos', () => {
  const SEGREDO = { 'x-exclusao-secret': 'segredo-certo' };
  const confere = (args: Linha): Res => ({ data: args.p_segredo === 'segredo-certo' ? 'ok' : 'diferente', error: null });

  /** O que buffet_apagar devolve de verdade para o DONO. */
  const apagado = (extra: Linha = {}): Linha => ({
    ok: true, ensaio: false, ja_apagado: false, owner_id: DONO,
    empresa_ids: [EMPRESA], contas_auth: [DONO, MEMBRO_1], contas_compartilhadas: [MEMBRO_2],
    contas_para_liberar: [MEMBRO_2],
    storage: [
      { bucket: 'avatars', prefixo: `${DONO}/` },
      { bucket: 'avatars', prefixo: `${MEMBRO_1}/` },
      { bucket: 'crm-documentos', prefixo: `${EMPRESA}/` },
      { bucket: 'whatsapp-midia', prefixo: `${EMPRESA}/` },
    ],
    contagens: { 'public.fato_lead': 18, 'calendario.events': 3 },
    ...extra,
  });

  const base = (extra: Partial<Cenario> = {}, rpc: Cenario['rpc'] = {}): Cenario => ({
    tokens: { admin: ADMIN, dono: DONO },
    admins: [ADMIN],
    rpc: {
      buffet_exclusao_segredo_confere: confere,
      buffet_exclusoes_pendentes: () => ({ data: [{ owner_id: DONO, apagar_em: '2026-10-01T00:00:00Z', apagado_em: null }], error: null }),
      buffet_apagar: (a) => ({ data: a.p_ensaio ? apagado({ ensaio: true }) : apagado(), error: null }),
      buffet_exclusao_concluida: () => ({ data: { ok: true }, error: null }),
      ...rpc,
    },
    arquivos: {
      avatars: [`${DONO}/foto.png`, `${MEMBRO_1}/a.jpg`, `${OUTRO}/fica.png`],
      'crm-documentos': [`${EMPRESA}/lead-1/contrato.pdf`, `${EMPRESA}/lead-1/anexos/foto.jpg`, `${EMPRESA}/raiz.pdf`, `${BUFFET_2}/fica.pdf`],
    },
    semBucket: ['whatsapp-midia'],
    ...extra,
  });

  it('OPTIONS responde o cors com o cabeçalho do agendador', async () => {
    const porta = carregar('apagar-buffets-vencidos', clienteFalso(base()).cliente);
    const op = await porta(new Request('https://x.teste', { method: 'OPTIONS' }));
    expect(op.headers.get('Access-Control-Allow-Headers')).toBe('authorization, x-client-info, apikey, content-type, x-exclusao-secret');
  });

  it('a porta do agendador: segredo conferido pelo banco, mesmo vazio', async () => {
    const casos: Array<[Record<string, string>, Cenario['rpc'], number, unknown]> = [
      [{ 'x-exclusao-secret': 'errado' }, {}, 401, { erro: 'Não autorizado.' }],
      [{ 'x-exclusao-secret': '' }, {}, 401, { erro: 'Não autorizado.' }],
      [SEGREDO, { buffet_exclusao_segredo_confere: () => ({ data: 'sem_segredo', error: null }) }, 503,
        { erro: 'O segredo do agendador não está no cofre do banco.' }],
      [SEGREDO, { buffet_exclusao_segredo_confere: () => ({ data: null, error: { message: 'x' } }) }, 503,
        { erro: 'Não foi possível conferir o segredo do agendador.' }],
      // Veio o cabeçalho: a porta é só ele, mesmo com o JWT de um admin junto.
      [{ 'x-exclusao-secret': 'errado', ...comToken('admin') }, {}, 401, { erro: 'Não autorizado.' }],
    ];
    for (const [cab, rpc, status, corpo] of casos) {
      const { cliente, log } = clienteFalso(base({}, rpc));
      const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({ origem: 'agendador' }, cab));
      expect(r.status, JSON.stringify(cab)).toBe(status);
      expect(await r.json()).toEqual(corpo);
      expect(alvos(log, 'rpc buffet_apagar')).toHaveLength(0);
      expect(alvos(log, 'getUser')).toHaveLength(0);
    }
  });

  it('sem o cabeçalho: sem login ou login que não é admin leva 401', async () => {
    for (const cab of [{}, comToken('ruim'), comToken('dono')]) {
      const { cliente, log } = clienteFalso(base());
      const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({ ensaio: true }, cab));
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ erro: 'Não autorizado.' });
      expect(alvos(log, 'rpc buffet_apagar')).toHaveLength(0);
    }
  });

  it('o admin só entra para o ensaio: fora dele, 403 e nada é apagado', async () => {
    const { cliente, log } = clienteFalso(base());
    const porta = carregar('apagar-buffets-vencidos', cliente);
    for (const corpo of [{}, { ensaio: false }, { ensaio: false, owner_id: DONO }]) {
      const r = await porta(pedido(corpo, comToken('admin')));
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ erro: 'Fora do ensaio, só o agendador apaga.' });
    }
    expect(alvos(log, 'rpc buffet_apagar')).toHaveLength(0);
  });

  it('pedido inválido: 400', async () => {
    const porta = carregar('apagar-buffets-vencidos', clienteFalso(base()).cliente);
    for (const corpo of ['{x', [1], { ensaio: 'sim' }, { owner_id: 'abc' }, { origem: 'outra' }]) {
      const r = await porta(pedido(corpo, SEGREDO));
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(await r.json()).toEqual({ erro: 'Pedido inválido.', codigo: 'pedido_invalido' });
    }
  });

  it('o ensaio do admin roda a RPC com p_ensaio e não toca em arquivo nem em conta', async () => {
    const { cliente, log } = clienteFalso(base());
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({ ensaio: true, owner_id: DONO, origem: 'manual' }, comToken('admin')));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      ok: true, ensaio: true,
      processados: [{
        owner_id: DONO, resultado: 'ensaio', contagens: { 'public.fato_lead': 18, 'calendario.events': 3 },
        arquivos_apagados: 0, contas_apagadas: 0, falhas: [],
      }],
    });
    expect(alvos(log, 'rpc buffet_apagar')[0].args[0]).toEqual({ p_owner: DONO, p_ensaio: true });
    // O owner_id dado vale sozinho: a lista dos vencidos nem é lida.
    expect(alvos(log, 'rpc buffet_exclusoes_pendentes')).toHaveLength(0);
    for (const alvo of ['list', 'remove', 'deleteUser', 'updateUserById', 'rpc buffet_exclusao_concluida']) {
      expect(alvos(log, alvo), alvo).toHaveLength(0);
    }
  });

  it('a rodada de verdade: banco, arquivos descendo nas pastas, contas, ban das compartilhadas e o fechamento, nesta ordem', async () => {
    const { cliente, log, arquivos } = clienteFalso(base());
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({ origem: 'agendador' }, SEGREDO));
    expect(r.status).toBe(200);
    const corpo = await r.json();
    expect(corpo.ensaio).toBe(false);
    expect(corpo.processados).toEqual([{
      owner_id: DONO, resultado: 'apagado', contagens: { 'public.fato_lead': 18, 'calendario.events': 3 },
      arquivos_apagados: 5, contas_apagadas: 2, falhas: [],
    }]);
    expect(alvos(log, 'rpc buffet_apagar')[0].args[0]).toEqual({ p_owner: DONO, p_ensaio: false });
    // Só as pastas do buffet saíram; o resto da área de arquivos ficou.
    expect(arquivos.avatars).toEqual([`${OUTRO}/fica.png`]);
    expect(arquivos['crm-documentos']).toEqual([`${BUFFET_2}/fica.pdf`]);
    // A área que não existe não é falha.
    expect(alvos(log, 'list').some((l) => l.args[0] === 'whatsapp-midia')).toBe(true);
    // A pasta da empresa foi lida sem a barra do fim, e as subpastas também.
    expect(alvos(log, 'list').filter((l) => l.args[0] === 'crm-documentos').map((l) => l.args[1]))
      .toEqual([EMPRESA, `${EMPRESA}/lead-1`, `${EMPRESA}/lead-1/anexos`]);
    expect(alvos(log, 'deleteUser').map((l) => l.args[0])).toEqual([DONO, MEMBRO_1]);
    expect(alvos(log, 'updateUserById').map((l) => l.args)).toEqual([[MEMBRO_2, { ban_duration: 'none' }]]);
    const ordem = ['rpc buffet_apagar', 'remove', 'deleteUser', 'updateUserById', 'rpc buffet_exclusao_concluida']
      .map((alvo) => log.findIndex((l) => l.alvo === alvo));
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(alvos(log, 'rpc buffet_exclusao_concluida')[0].args[0]).toEqual({ p_owner: DONO });
  });

  it('muitos arquivos saem de 100 em 100 e a listagem pagina', async () => {
    const muitos = Array.from({ length: 1_150 }, (_, i) => `${EMPRESA}/f${String(i).padStart(4, '0')}.pdf`);
    const { cliente, log, arquivos } = clienteFalso(base({ arquivos: { 'crm-documentos': muitos } }));
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO));
    const item = (await r.json()).processados[0];
    expect(item.resultado).toBe('apagado');
    expect(item.arquivos_apagados).toBe(1_150);
    expect(arquivos['crm-documentos']).toEqual([]);
    const remocoes = alvos(log, 'remove').filter((l) => l.args[0] === 'crm-documentos');
    expect(remocoes.map((l) => l.args[1])).toEqual([...Array(11).fill(100), 50]);
    expect(alvos(log, 'list').filter((l) => l.args[0] === 'crm-documentos')).toHaveLength(2);
  });

  it('pasta fora do formato (raiz da área) ou área fora da lista: nada é listado nela e o buffet fica pendente', async () => {
    const { cliente, log } = clienteFalso(base({}, {
      buffet_apagar: () => ({
        data: apagado({ storage: [{ bucket: 'avatars', prefixo: '' }, { bucket: 'avatars', prefixo: '/' }, { bucket: 'marca', prefixo: `${DONO}/` }] }),
        error: null,
      }),
    }));
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO));
    const item = (await r.json()).processados[0];
    expect(item.resultado).toBe('pendente');
    expect(item.falhas).toEqual([
      'Pasta inválida em avatars: nada apagado nela.',
      'Pasta inválida em avatars: nada apagado nela.',
      'Área de arquivos fora da lista: nada apagado nela.',
    ]);
    expect(alvos(log, 'list')).toHaveLength(0);
    expect(alvos(log, 'rpc buffet_exclusao_concluida')).toHaveLength(0);
  });

  it('o que falha fora do banco deixa o buffet pendente, sem fechamento, e a conta que já sumiu conta como apagada', async () => {
    const { cliente, log } = clienteFalso(base({ removeFalha: ['avatars'], semConta: [DONO], deleteFalha: [MEMBRO_1], banFalha: [MEMBRO_2] }));
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO));
    const item = (await r.json()).processados[0];
    expect(item.resultado).toBe('pendente');
    expect(item.contas_apagadas).toBe(1);
    expect(item.falhas).toEqual([
      'Arquivos de avatars não apagados.',
      'Arquivos de avatars não apagados.',
      '1 conta(s) de login não apagada(s).',
      '1 conta(s) de outro buffet continuam travadas no login.',
    ]);
    expect(alvos(log, 'rpc buffet_exclusao_concluida')).toHaveLength(0);
    for (const f of item.falhas) expect(f).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it('a rodada seguinte retoma: ja_apagado refaz arquivos e contas e fecha', async () => {
    const { cliente, log } = clienteFalso(base({}, {
      buffet_apagar: () => ({
        data: { ok: true, ja_apagado: true, owner_id: DONO, contas_auth: [DONO], empresa_ids: [EMPRESA],
          storage: [{ bucket: 'avatars', prefixo: `${DONO}/` }] },
        error: null,
      }),
    }));
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO));
    const item = (await r.json()).processados[0];
    expect(item).toMatchObject({ resultado: 'apagado', contas_apagadas: 1, arquivos_apagados: 1, contagens: {} });
    expect(alvos(log, 'rpc buffet_exclusao_concluida')).toHaveLength(1);
  });

  it('o fechamento recusado deixa pendente com o código', async () => {
    const { cliente } = clienteFalso(base({}, {
      buffet_exclusao_concluida: () => ({ data: { ok: false, codigo: 'nao_apagado', mensagem: 'Os dados deste buffet ainda não foram apagados.' }, error: null }),
    }));
    const item = (await (await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO))).json()).processados[0];
    expect(item).toMatchObject({ resultado: 'pendente', codigo: 'nao_apagado', falhas: ['O fechamento da exclusão não foi gravado.'] });
  });

  it('recusa e erro de um buffet não param os outros; no máximo 5 por rodada', async () => {
    const ids = Array.from({ length: 7 }, (_, i) => `0000000${i}-0000-4000-8000-00000000000${i}`);
    const respostas: Record<string, Res> = {
      [ids[0]]: { data: { ok: false, codigo: 'tabela_sem_regra', mensagem: 'Há tabela nova sem regra de exclusão. Nada foi apagado.', detalhe: ['public.tabela_nova'] }, error: null },
      [ids[1]]: { data: null, error: { code: '23503', message: 'viola a chave' } },
      [ids[2]]: { data: { ok: false, codigo: 'prazo_nao_venceu', mensagem: 'O prazo de 30 dias deste buffet ainda não venceu.' }, error: null },
    };
    const { cliente, log } = clienteFalso(base({ arquivos: {} }, {
      buffet_exclusoes_pendentes: () => ({ data: ids.map((owner_id) => ({ owner_id })), error: null }),
      buffet_apagar: (a) => respostas[String(a.p_owner)]
        ?? { data: apagado({ owner_id: a.p_owner, contas_auth: [], contas_para_liberar: [], storage: [] }), error: null },
    }));
    const corpo = await (await carregar('apagar-buffets-vencidos', cliente)(pedido({ origem: 'agendador' }, SEGREDO))).json();
    expect(corpo.processados.map((p: Linha) => [p.resultado, p.codigo ?? null])).toEqual([
      ['recusado', 'tabela_sem_regra'],
      ['pendente', 'erro_banco'],
      ['recusado', 'prazo_nao_venceu'],
      ['apagado', null],
      ['apagado', null],
    ]);
    expect(corpo.processados[0].falhas).toEqual(['public.tabela_nova']);
    expect(alvos(log, 'rpc buffet_apagar')).toHaveLength(5);
  });

  it('a lista dos vencidos que não sai do banco: 500', async () => {
    const { cliente } = clienteFalso(base({}, { buffet_exclusoes_pendentes: () => ({ data: null, error: { message: 'x' } }) }));
    const r = await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ erro: 'Não foi possível ler os buffets em exclusão.', codigo: 'erro_banco' });
  });

  it('nenhum vencido: rodada vazia', async () => {
    const { cliente } = clienteFalso(base({}, { buffet_exclusoes_pendentes: () => ({ data: [], error: null }) }));
    expect(await (await carregar('apagar-buffets-vencidos', cliente)(pedido({}, SEGREDO))).json())
      .toEqual({ ok: true, ensaio: false, processados: [] });
  });
});

// ═════════════════════════════════════════════════════════════════════════
// 4. O texto
// ═════════════════════════════════════════════════════════════════════════

describe('texto das funções, do config.toml e do agendador', () => {
  const arquivos = [
    'supabase/functions/_shared/conta-admin.ts',
    'supabase/functions/situacao-buffet/index.ts',
    'supabase/functions/apagar-buffets-vencidos/index.ts',
    'supabase/agendador/apagar-buffets-vencidos.sql',
  ];

  it('sem travessão, sem o provedor de e-mail e sem a tabela da trava do envio', () => {
    for (const f of arquivos) {
      const texto = ler(f);
      expect(texto, f).not.toContain('—');
      expect(texto, f).not.toContain('api.resend.com');
      expect(texto, f).not.toMatch(/["'`]email_config["'`]/);
    }
  });

  it('o log nunca leva o corpo do pedido nem o token', () => {
    for (const f of arquivos.slice(0, 3)) {
      const logs = ler(f).split('\n').filter((l) => l.includes('console.'));
      for (const l of logs) expect(l, l).not.toMatch(/\b(token|corpo|email|nome|redirectTo)\b/);
    }
  });

  it('a rotina é publicada sem verificação de JWT; a situacao-buffet fica com o padrão', () => {
    const toml = ler('supabase/config.toml');
    expect(toml).toMatch(/\[functions\.apagar-buffets-vencidos\]\s*\nverify_jwt = false/);
    expect(toml).not.toContain('[functions.situacao-buffet]');
    expect(toml).not.toContain('[functions.bloqueio-membro]');
  });

  it('o agendador: horário, segredos do Vault, cabeçalho, tempo e o roteiro', () => {
    const sql = ler('supabase/agendador/apagar-buffets-vencidos.sql');
    expect(sql).toContain("'apagar-buffets-vencidos',\n  '27 6 * * *',");
    expect(sql).toContain("'https://gfdabsaqhsupikvpcbge.supabase.co/functions/v1/apagar-buffets-vencidos',\n  'buffet_exclusao_url',");
    expect(sql).toContain("encode(extensions.gen_random_bytes(32), 'hex'),\n  'buffet_exclusao_secret',");
    expect(sql).toContain("'x-exclusao-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'buffet_exclusao_secret')");
    expect(sql).toContain("body := jsonb_build_object('origem', 'agendador'),");
    expect(sql).toContain('timeout_milliseconds := 150000');
    expect(sql).toContain("-- select cron.unschedule('apagar-buffets-vencidos');");
    expect(sql).toContain("-- delete from vault.secrets where name in ('buffet_exclusao_url', 'buffet_exclusao_secret');");
    expect(sql).toMatch(/jsonb_build_object\('ensaio', true/);
    // O roteiro: migração, Vault, função, ensaio e só depois o cron.
    const pos = ['20261007180000_buffet_situacao_e_convites.sql', 'bloco B', 'verify_jwt DESLIGADO', 'bloco D1', 'bloco C (ligar']
      .map((t) => sql.indexOf(t));
    pos.forEach((p, i) => expect(p, String(i)).toBeGreaterThan(-1));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    // O único POST que roda direto é o de dentro do schedule: ensaio e
    // desligar ficam comentados.
    const linhas = sql.split('\n');
    expect(linhas.filter((l) => /^\s*select net\.http_post/.test(l))).toHaveLength(1);
    expect(linhas.some((l) => /^\s*select cron\.unschedule/.test(l))).toBe(false);
    expect(linhas.some((l) => /^\s*delete from vault/.test(l))).toBe(false);
  });

  it('o minuto 27 não é de nenhum outro agendador (fora a fila do WhatsApp, que roda todo minuto)', () => {
    const outros = ['email-fila.sql', 'guru-ofertas.sql', 'whatsapp.sql']
      .map((f) => ler(`supabase/agendador/${f}`))
      .join('\n');
    const minutos = [...outros.matchAll(/cron\.schedule\(\s*'([^']+)',\s*'([^']+)'/g)]
      .map((m) => ({ nome: m[1], minuto: m[2].split(' ')[0] }));
    expect(minutos.length).toBeGreaterThan(4);
    const cobre = (expr: string, alvo: number) => expr.split(',').some((parte) => {
      const [faixa, passo] = parte.split('/');
      if (faixa === '*') return passo ? alvo % Number(passo) === 0 : true;
      const [ini, fim] = faixa.split('-').map(Number);
      if (fim === undefined) return alvo === ini;
      return alvo >= ini && alvo <= fim && (alvo - ini) % Number(passo ?? 1) === 0;
    });
    const dividem = minutos.filter((m) => cobre(m.minuto, 27)).map((m) => m.nome);
    expect(dividem).toEqual(['whatsapp-fila']);
  });
});
