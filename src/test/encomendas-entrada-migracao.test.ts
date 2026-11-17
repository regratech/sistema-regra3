// A migração 20261117120000: a função da entrada nas Encomendas e a chave
// 'encomendas' do grupo de acesso. Conferido no texto do SQL, sem banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261117120000_encomendas_entrada.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261117120000_encomendas_entrada.sql');
const lista = (t: string) => {
  const m = t.match(/function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/);
  expect(m).not.toBeNull();
  return [...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
};
const ONZE = ['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm', 'financeiro',
  'solucoes', 'meus_dados', 'equipe', 'conversas', 'produtos'];

describe('migração 20261117120000 (entrada nas Encomendas)', () => {
  it('a função é security definer, com search_path e retorno jsonb', () => {
    expect(sql).toContain('create or replace function calendario.minha_entrada_nas_encomendas()\nreturns jsonb');
    expect(sql).toMatch(/minha_entrada_nas_encomendas\(\)[\s\S]*?security definer\nset search_path to 'calendario', 'public'/);
  });

  it('só quem está logado executa: revoke de public, anon e service_role, grant a authenticated', () => {
    expect(sql).toContain('revoke all on function calendario.minha_entrada_nas_encomendas() from public, anon, service_role;');
    expect(sql).toContain('grant execute on function calendario.minha_entrada_nas_encomendas() to authenticated;');
  });

  it('devolve os sete campos, nulo sem login e papel sempre dentro dos quatro', () => {
    for (const c of ['usuario_id', 'email', 'dono_id', 'papel', 'admin', 'tem_aba', 'bloqueado']) {
      expect(sql).toContain(`'${c}'`);
    }
    expect(sql).toContain('if _uid is null then\n    return null;');
    expect(sql).toContain("'dono_id',    coalesce(calendario.meu_dono_id(), _uid)");
    expect(sql).toContain("_papel := 'dono';");
    expect(sql).toContain("_papel not in ('admin_equipe', 'editor', 'leitura') then");
    expect(sql).toContain("_papel := 'leitura';");
    expect(sql).toContain("_admin or 'encomendas' = any (calendario.minhas_funcionalidades())");
    expect(sql).toContain('calendario.minha_conta_bloqueada()');
    expect(sql).toContain('ausente, vazio ou for qualquer outro valor');
  });

  it("funcionalidades_com_tela: as 11 de hoje mais 'encomendas', com o mesmo revoke", () => {
    expect(lista(sql)).toEqual([...ONZE, 'encomendas']);
    expect(sql).toContain('revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;');
  });

  it('a migração confere os pré-requisitos, tem lock_timeout e a conferência à mão', () => {
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
    for (const f of ['calendario.meu_dono_id()', 'calendario.minhas_funcionalidades()',
      'calendario.minha_conta_bloqueada()', 'calendario.funcionalidades_com_tela()']) {
      expect(sql).toContain(`to_regprocedure('${f}')`);
    }
    expect(sql).toContain("to_regprocedure('calendario.has_role(uuid, calendario.app_role)')");
    expect(sql).toContain("to_regclass('calendario.members')");
    const conf = sql.slice(sql.indexOf('-- Conferência (rodar à mão'));
    expect(conf).toContain('select calendario.minha_entrada_nas_encomendas();');
    expect(conf).toContain("select 'encomendas' = any (calendario.funcionalidades_com_tela());");
  });

  it('o desfazer apaga a função, tira a chave dos grupos e volta às 11', () => {
    expect(rollback).toContain('drop function if exists calendario.minha_entrada_nas_encomendas();');
    expect(rollback).toContain("set features = array_remove(features, 'encomendas')");
    expect(lista(rollback)).toEqual(ONZE);
    expect(rollback).toContain("set local lock_timeout = '5s';");
  });
});
