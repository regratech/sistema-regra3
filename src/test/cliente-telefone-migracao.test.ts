// O telefone como chave do cliente e a exclusão com aviso: o que a migração
// 20260928180000 promete, conferido no texto do SQL (sem banco), e a cópia da
// chave que a central de conversas carrega
// (supabase/functions/_shared/whatsapp-mensagem.ts).
//
// A chave tem três donos (o banco, a tela e a central) e os três precisam dar o
// mesmo resultado para qualquer entrada: se um mudar a regra sozinho, a tela
// deixa passar o número que o índice recusa, ou a conversa do WhatsApp não acha
// o cliente que já está no cadastro. Se alguém mexer na migração e tirar uma trava (o DELETE fechado, a
// permissão do dono, a ordem dos bloqueios), o teste acusa antes do banco.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chaveDoTelefone as chaveDaTela } from '@/lib/telefone';
import * as daCentral from '../../supabase/functions/_shared/whatsapp-mensagem';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');

const CAMINHO = 'supabase/migrations/20260928180000_cliente_telefone_unico_e_exclusao.sql';
const CAMINHO_ROLLBACK = 'supabase/migrations/ROLLBACK-20260928180000_cliente_telefone_unico_e_exclusao.sql';
const sql = ler(CAMINHO);
const rb = existsSync(join(process.cwd(), CAMINHO_ROLLBACK)) ? ler(CAMINHO_ROLLBACK) : '';

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O corpo inteiro de uma função, do "create" até o "$fn$;" que a fecha. */
function funcao(texto: string, nome: string): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function ${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const fim = texto.indexOf('$fn$;', inicio);
  if (fim < 0) throw new Error(`função ${nome} sem o $fn$; do fim`);
  return texto.slice(inicio, fim + 5);
}

/** O cabeçalho da função (até o primeiro $fn$): language, security definer, search_path. */
const cabecalho = (bloco: string) => bloco.slice(0, bloco.indexOf('$fn$'));

/** A posição de um trecho, falhando alto se ele não estiver lá. */
function onde(texto: string, trecho: string): number {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`trecho não encontrado: ${trecho}`);
  return i;
}

const TRAVESSAO = String.fromCharCode(0x2014);
// Espaço especial invisível (o que o trim() do JavaScript tira): no texto da
// migração ele vai escrito como \xa0, nunca colado, senão ninguém enxerga.
const INVISIVEIS = [0xa0, 0x1680, 0x2000, 0x2005, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]
  .map((c) => String.fromCharCode(c));

/** Os casos do contrato: os mesmos que o ensaio no banco rodou em public.telefone_chave. */
const CASOS: Array<[string | null, string | null]> = [
  ['(11) 98765-0001', '5511987650001'],
  ['11987650001', '5511987650001'],
  ['+5511987650001', '5511987650001'],
  ['+55 (11) 98765-0001', '5511987650001'],
  ['+555511987650001', '5511987650001'],
  ['+55555511987650001', '5511987650001'],
  ['5511987650001', '5511987650001'],
  ['(55) 99876-5432', '5555998765432'],
  ['+5555998765432', '5555998765432'],
  ['(31) 3295-1717', '553132951717'],
  ['+14155550123', '14155550123'],
  ['', null],
  [null, null],
  ['   ', null],
  ['abc', null],
  // O "+" depois de um espaço especial: o trim() tira, o SQL também.
  [`${String.fromCharCode(0xa0)}+1 415 555 0123`, '14155550123'],
  [' \t+1 415 555 0123', '14155550123'],
];

describe('a chave do telefone', () => {
  it('a tela e a central dão o resultado do contrato em todos os casos', () => {
    for (const [entrada, esperado] of CASOS) {
      expect(chaveDaTela(entrada), `tela ${JSON.stringify(entrada)}`).toBe(esperado);
      expect(daCentral.chaveDoTelefone(entrada), `central ${JSON.stringify(entrada)}`).toBe(esperado);
    }
  });

  it('o SQL faz a mesma conta, passo a passo', () => {
    const chave = funcao(sql, 'public.telefone_chave');
    expect(cabecalho(chave)).toContain('language plpgsql\nimmutable\nparallel safe\nset search_path to \'\'');
    // Só 0 a 9, como o \D do JavaScript (o [[:digit:]] do banco pegaria outros algarismos).
    expect(chave).toContain("regexp_replace(coalesce(_t, ''), '[^0-9]', '', 'g')");
    // O "+" depois do mesmo espaço que o trim() tira.
    expect(chave).toContain(
      "!~ '^[\\t\\n\\v\\f\\r \\xa0\\x1680\\x2000-\\x200a\\x2028\\x2029\\x202f\\x205f\\x3000\\xfeff]*[+]'",
    );
    expect(chave).toContain("and length(_d) in (10, 11) then\n    _d := '55' || _d;");
    expect(chave).toContain("while left(_d, 4) = '5555' and length(_d) > 13 loop\n    _d := substr(_d, 3);");
    expect(chave).toMatch(/if _d = '' then\s+return null;/);
  });

  it('a central grava sempre E.164, e o número do WhatsApp não ganha 55', () => {
    expect(daCentral.telefoneDoCadastro('(11) 98765-0001')).toBe('+5511987650001');
    expect(daCentral.telefoneDoCadastro('+555511984491012')).toBe('+5511984491012');
    // Sem DDD, longo demais ou começando em 0 não vira cliente.
    expect(daCentral.telefoneDoCadastro('98765-0001')).toBeNull();
    expect(daCentral.telefoneDoCadastro('+1234567890123456')).toBeNull();
    expect(daCentral.telefoneDoCadastro('011 98765 0001')).toBeNull();
    expect(daCentral.telefoneDoCadastro('')).toBeNull();
    // 11 dígitos dos EUA vindos do WhatsApp: com a regra do nacional virariam +55.
    expect(daCentral.telefoneDoWhatsapp('14155550123')).toBe('+14155550123');
    expect(daCentral.telefoneDoWhatsapp('5511987650001')).toBe('+5511987650001');
  });

  it('o celular com e sem o nono dígito são duas formas do mesmo número, a com o 9 primeiro', () => {
    expect(daCentral.formasDoCelular('+553187654321')).toEqual(['+5531987654321', '+553187654321']);
    expect(daCentral.formasDoCelular('+5531987654321')).toEqual(['+5531987654321', '+553187654321']);
    // DDD 55 (Rio Grande do Sul) também tem celular.
    expect(daCentral.formasDoCelular('+5555998765432')).toEqual(['+5555998765432', '+555598765432']);
    // Fixo (começa de 2 a 5) e número de fora do Brasil têm uma forma só.
    expect(daCentral.formasDoCelular('+553132951717')).toEqual(['+553132951717']);
    expect(daCentral.formasDoCelular('+551139876543')).toEqual(['+551139876543']);
    expect(daCentral.formasDoCelular('+14155550123')).toEqual(['+14155550123']);
  });
});

describe('a migração do telefone único e da exclusão', () => {
  it('segue o padrão do projeto: lock_timeout antes da primeira DDL, sem travessão nem espaço invisível', () => {
    for (const [nome, texto] of [['migração', sql], ['rollback', rb]] as const) {
      expect(texto, nome).not.toContain(TRAVESSAO);
      for (const c of INVISIVEIS) expect(texto.includes(c), `${nome} U+${c.charCodeAt(0).toString(16)}`).toBe(false);
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava, nome).toBeGreaterThan(-1);
      expect(trava, nome).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|update|delete|comment|do) /m));
      expect((texto.split('$fn$').length - 1) % 2, nome).toBe(0);
    }
  });

  it('toda função security definer fixa o search_path, e são as seis esperadas', () => {
    const blocos = sql.split(/^create (?:or replace )?function /m).slice(1);
    expect(blocos.map((b) => b.slice(0, b.indexOf('('))).sort()).toEqual([
      'private.crm_cliente_bloqueios', 'private.crm_pode_excluir_cliente',
      'public.crm_cliente_com_telefone', 'public.crm_cliente_excluir', 'public.crm_cliente_exclusao',
      'public.telefone_chave',
    ]);
    for (const b of blocos) expect(cabecalho(b), b.slice(0, 60)).toMatch(/set search_path to '[^']*'/);
    const definer = blocos.filter((b) => cabecalho(b).includes('security definer')).map((b) => b.slice(0, b.indexOf('(')));
    expect(definer.sort()).toEqual([
      'private.crm_cliente_bloqueios', 'private.crm_pode_excluir_cliente',
      'public.crm_cliente_excluir', 'public.crm_cliente_exclusao',
    ]);
  });

  it('a trava da autopromoção vem antes de tudo: sem a 20260927121000 a migração para', () => {
    // O vendedor que grava em usuario ou empresa vira dono e exclui cliente.
    const trava = sql.slice(onde(sql, 'do $trava$'), onde(sql, 'end $trava$;'));
    expect(onde(sql, "set local lock_timeout = '5s';")).toBeLessThan(onde(sql, 'do $trava$'));
    expect(onde(sql, 'end $trava$;')).toBeLessThan(onde(sql, 'create or replace function public.telefone_chave('));
    expect(onde(sql, 'end $trava$;')).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|delete|comment) /m));
    expect(trava).toContain("unnest(array['usuario', 'empresa'])");
    expect(trava).toContain("unnest(array['INSERT', 'UPDATE'])");
    expect(trava).toContain("has_table_privilege('authenticated', format('public.%I', t.tabela), p.privilegio)");
    expect(trava).toContain("and pol.policyname = 'tenant_isolation'");
    expect(trava).toContain(
      "raise exception 'Aplique 20260927121000_papeis_sem_autopromocao antes: sem ela o vendedor se promove a dono e exclui cliente. Ainda aberto: %', _abertos;",
    );
    // A migração que a trava exige é a que fecha a escrita nas duas tabelas.
    const papeis = ler('supabase/migrations/20260927121000_papeis_sem_autopromocao.sql');
    expect(papeis).toContain('drop policy if exists tenant_isolation on public.usuario;');
    expect(papeis).toContain('drop policy if exists tenant_isolation on public.empresa;');
    expect(papeis).toContain('revoke insert, update, delete, truncate, references, trigger on public.usuario from anon, authenticated;');
    expect(papeis).toContain('revoke insert, update, delete, truncate, references, trigger on public.empresa from anon, authenticated;');
  });

  it('a guarda vem antes das regras e para com a lista dos clientes', () => {
    const guarda = onde(sql, "raise exception 'Telefone repetido no mesmo buffet.");
    expect(guarda).toBeLessThan(onde(sql, 'add constraint dim_cliente_telefone_obrigatorio'));
    expect(guarda).toBeLessThan(onde(sql, 'create unique index if not exists uq_dim_cliente_telefone'));
    expect(onde(sql, "raise exception 'Cliente sem telefone.")).toBeLessThan(onde(sql, 'add constraint dim_cliente_telefone_obrigatorio'));
    // A guarda roda depois de existir a chave que ela usa.
    expect(onde(sql, 'create or replace function public.telefone_chave(')).toBeLessThan(guarda);
    expect(sql).toContain('group by 1, 2\n          having count(*) > 1) g;');
  });

  it('o telefone é obrigatório e único por buffet, pela chave', () => {
    expect(sql).toContain(
      'alter table public.dim_cliente add constraint dim_cliente_telefone_obrigatorio\n'
      + '  check (public.telefone_chave(telefone) is not null);',
    );
    expect(sql).toContain(
      'create unique index if not exists uq_dim_cliente_telefone\n'
      + '  on public.dim_cliente (empresa_id, public.telefone_chave(telefone));',
    );
    // A unique antiga (texto) sai antes: com as duas, a repetição exata responderia com o nome velho.
    expect(onde(sql, 'drop constraint if exists dim_cliente_empresa_id_telefone_key;'))
      .toBeLessThan(onde(sql, 'create unique index if not exists uq_dim_cliente_telefone'));
    // O DDI dobrado é corrigido só onde a chave perdeu dígitos.
    expect(sql).toContain(
      "   set telefone = '+' || public.telefone_chave(telefone)\n"
      + " where btrim(telefone) like '+%'\n"
      + "   and public.telefone_chave(telefone) <> regexp_replace(telefone, '[^0-9]', '', 'g');",
    );
  });

  it('crm_cliente_com_telefone lê como quem chama e devolve no máximo um', () => {
    const f = funcao(sql, 'public.crm_cliente_com_telefone');
    expect(f).toContain('(_empresa uuid, _telefone text, _ignorar uuid default null)');
    expect(f).toContain('returns table (id uuid, nome text, ativo boolean)');
    expect(cabecalho(f)).toContain('language sql\nstable\nsecurity invoker');
    expect(f).toContain('where c.empresa_id = _empresa');
    expect(f).toContain('and public.telefone_chave(c.telefone) = public.telefone_chave(_telefone)');
    expect(f).toContain('and (_ignorar is null or c.id <> _ignorar)');
    expect(f).toContain('limit 1;');
  });

  it('quem exclui: admin do sistema, ou dono e admin da equipe de quem enxerga o buffet', () => {
    const f = funcao(sql, 'private.crm_pode_excluir_cliente');
    expect(f).toContain('select private.e_admin()');
    expect(f).toContain('coalesce(_empresa = private.empresa_do_buffet(), false)');
    expect(f).toContain('e.id = _empresa and e.dono_user_id = auth.uid()');
    expect(f).toContain("u.auth_user_id = auth.uid() and u.perfil = 'dono'");
    expect(f).toContain('join public.empresa e on e.dono_user_id = m.owner_id');
    expect(f).toContain("and m.permissions->>'role' = 'admin_equipe'");
    // O vendedor (comercial) e o gerente pelo perfil não entram.
    expect(f).not.toMatch(/perfil (=|in) [^\n]*(comercial|gerente)/);
  });

  it('o aviso da tela: lê só quem enxerga o cliente e devolve as quatro partes', () => {
    const f = funcao(sql, 'public.crm_cliente_exclusao');
    expect(f).toContain('if not coalesce(private.e_admin() or _c.empresa_id = private.empresa_do_buffet(), false) then');
    expect(f).toContain("using errcode = 'insufficient_privilege'");
    for (const k of ["'nome'", "'pode_excluir'", "'bloqueios'", "'vai_junto'"]) expect(f, k).toContain(k);
    for (const k of ['contatos', 'documentos', 'interacoes', 'compromissos']) expect(f, k).toContain(`'${k}',`);
    expect(f).toContain('private.crm_pode_excluir_cliente(_c.empresa_id)');
  });

  it('os bloqueios, na ordem da mensagem: negócios primeiro', () => {
    const chaves = ['negocios', 'contratos', 'nps', 'indicacoes', 'operacoes', 'receitas'];
    const bloqueios = funcao(sql, 'private.crm_cliente_bloqueios');
    const posicoes = chaves.map((k) => onde(bloqueios, `'${k}',`));
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
    expect(bloqueios).toContain('public.fato_indicacao x where x.cliente_indicador_id = _id');
    expect(bloqueios).toContain('calendario.operacoes x where x.cliente_id = _id');
    expect(bloqueios).toContain('public.fin_receita x where x.cliente_id = _id');
    const excluir = funcao(sql, 'public.crm_cliente_excluir');
    const naMensagem = [...excluir.matchAll(/\((\d), '(\w+)',/g)].map((m) => m[2]);
    expect(naMensagem).toEqual(chaves);
  });

  it('crm_cliente_excluir trava a linha, confere a permissão antes e diz o que está no caminho', () => {
    const f = funcao(sql, 'public.crm_cliente_excluir');
    const trava = onde(f, '   where c.id = _id\n     for update;');
    const permissao = onde(f, 'if not private.crm_pode_excluir_cliente(_c.empresa_id) then');
    const bloqueios = onde(f, '_bloqueios := private.crm_cliente_bloqueios(_c.id);');
    const docs = onde(f, 'into _docs');
    const apaga = onde(f, 'delete from public.dim_cliente where id = _c.id;');
    expect(trava).toBeLessThan(permissao);
    expect(permissao).toBeLessThan(bloqueios);
    expect(bloqueios).toBeLessThan(docs);
    expect(docs).toBeLessThan(apaga);
    expect(f).toContain("raise exception 'Só o dono e o admin da equipe excluem cliente' using errcode = 'insufficient_privilege';");
    expect(f).toContain("raise exception '% tem % %. Exclua % antes de excluir o cliente.',");
    expect(f).toContain("using errcode = 'check_violation';");
    // Os exemplos do pedido saem desta tabela, no singular e no plural.
    expect(f).toContain("(1, 'negocios',   'negócio',                  'negócios',                  'o negócio',            'os negócios')");
    expect(f).toContain("(5, 'operacoes',  'operação em Operações',    'operações em Operações',    'a operação',           'as operações')");
    expect(f).toContain("return jsonb_build_object('documentos', _docs);");
    expect(f).toContain("and nullif(btrim(d.arquivo_url), '') is not null;");
  });

  it('as frases que chegam à tela seguem as regras de escrita', () => {
    const frases = [...sql.matchAll(/raise exception '([^']*)'/g)].map((m) => m[1]);
    const excluir = funcao(sql, 'public.crm_cliente_excluir');
    const valores = excluir.slice(onde(excluir, 'from (values'), onde(excluir, ') as v ('));
    const tabela = [...valores.matchAll(/'([^']*)'/g)].map((m) => m[1]);
    expect(frases.length).toBeGreaterThan(4);
    expect(tabela.length).toBe(30);
    for (const f of [...frases, ...tabela]) {
      expect(f, f).not.toMatch(/, e /);
      expect(f, f).not.toContain(TRAVESSAO);
    }
  });
});

describe('os privilégios', () => {
  it('excluir só pela RPC: DELETE e TRUNCATE saem de authenticated e anon', () => {
    expect(sql).toContain('revoke delete, truncate on public.dim_cliente from authenticated, anon;');
    expect(sql).not.toMatch(/grant [^;]*(delete|truncate)[^;]* on public\.dim_cliente/);
  });

  it('as três RPCs para authenticated e service_role, nunca para anon', () => {
    for (const f of [
      'public.crm_cliente_com_telefone(uuid, text, uuid)',
      'public.crm_cliente_exclusao(uuid)',
      'public.crm_cliente_excluir(uuid)',
    ]) {
      expect(sql, f).toContain(`revoke execute on function ${f} from public, anon;`);
      expect(sql, f).toContain(`grant execute on function ${f} to authenticated, service_role;`);
    }
    expect(sql).toContain('revoke execute on function public.telefone_chave(text) from public, anon;');
    expect(sql).toContain('grant execute on function public.telefone_chave(text) to authenticated, service_role;');
    expect(sql).not.toMatch(/grant execute on function [^;]* to [^;]*\banon\b/);
  });

  it('as auxiliares ficam em private e não viram RPC', () => {
    for (const f of ['private.crm_pode_excluir_cliente(uuid)', 'private.crm_cliente_bloqueios(uuid)']) {
      expect(sql, f).toContain(`revoke execute on function ${f} from public, anon, authenticated;`);
      expect(sql, f).not.toContain(`grant execute on function ${f}`);
    }
  });
});

describe('o rollback', () => {
  it('o arquivo existe', () => {
    expect(existsSync(join(process.cwd(), CAMINHO_ROLLBACK))).toBe(true);
  });

  it('tira as funções, o índice e o check, e só depois a chave', () => {
    for (const f of [
      'public.crm_cliente_excluir(uuid)', 'public.crm_cliente_exclusao(uuid)',
      'private.crm_cliente_bloqueios(uuid)', 'private.crm_pode_excluir_cliente(uuid)',
      'public.crm_cliente_com_telefone(uuid, text, uuid)', 'public.telefone_chave(text)',
    ]) {
      expect(rb, f).toContain(`drop function if exists ${f};`);
    }
    const chave = onde(rb, 'drop function if exists public.telefone_chave(text);');
    expect(onde(rb, 'drop index if exists public.uq_dim_cliente_telefone;')).toBeLessThan(chave);
    expect(onde(rb, 'drop constraint if exists dim_cliente_telefone_obrigatorio;')).toBeLessThan(chave);
  });

  it('devolve a unique antiga e o DELETE de authenticated, sem anon e sem TRUNCATE', () => {
    expect(rb).toContain('alter table public.dim_cliente add constraint dim_cliente_empresa_id_telefone_key unique (empresa_id, telefone);');
    expect(rb).toContain('grant delete on public.dim_cliente to authenticated;');
    expect(rb).not.toMatch(/grant [^;]*truncate/);
    expect(rb).not.toMatch(/grant [^;]* to [^;]*\banon\b/);
  });
});
