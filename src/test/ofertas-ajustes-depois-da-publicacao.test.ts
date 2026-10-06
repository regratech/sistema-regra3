// Os dois ajustes feitos na publicação das ofertas antes da venda
// (06/10/2026), conferidos no texto das migrações, sem banco (as duas foram
// aplicadas e conferidas no banco por md5 do corpo).
//
//   20261006170000: "nova" e "recente" só pela data de CRIAÇÃO. O Guru devolve
//   o updated_at da oferta como o instante da consulta, e com a alteração
//   contando as 71 ofertas ativas sem venda viravam "Nova".
//   20261006180000: pelo mesmo motivo, a busca para de regravar a data de
//   alteração das ofertas que já existem (eram 300 escritas por rodada).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

const criacao = tirarComentarios(ler('supabase/migrations/20261006170000_ofertas_novas_pela_criacao.sql'));
const criacaoVolta = tirarComentarios(ler('supabase/migrations/ROLLBACK-20261006170000_ofertas_novas_pela_criacao.sql'));
const semRegravar = tirarComentarios(ler('supabase/migrations/20261006180000_ofertas_sem_regravar_alteracao.sql'));
const semRegravarVolta = tirarComentarios(ler('supabase/migrations/ROLLBACK-20261006180000_ofertas_sem_regravar_alteracao.sql'));

describe('nova e recente só pela data de criação (20261006170000)', () => {
  it('as duas regras ignoram a data de alteração', () => {
    expect(criacao).toMatch(/select coalesce\(p_criada >= now\(\) - interval '60 days', false\)/);
    expect(criacao).toMatch(/select coalesce\(\(p_criada at time zone 'America\/Sao_Paulo'\)::date/);
    expect(criacao).not.toMatch(/greatest\(p_criada, p_alterada\)/);
  });

  it('a assinatura fica a mesma, para os chamadores não mudarem', () => {
    expect(criacao).toMatch(/guru_oferta_recente\(p_criada timestamptz, p_alterada timestamptz\)/);
    expect(criacao).toMatch(/guru_oferta_nova\(p_criada timestamptz, p_alterada timestamptz\)/);
  });

  it('o desfazer volta para a criação ou a alteração', () => {
    expect(criacaoVolta.match(/greatest\(p_criada, p_alterada\)/g)).toHaveLength(2);
  });
});

describe('a busca não regrava a data de alteração (20261006180000)', () => {
  it('a oferta que já existe não atualiza a data de alteração nem a usa para decidir se mudou', () => {
    const conflito = semRegravar.slice(semRegravar.indexOf('on conflict (oferta_id) do update'), semRegravar.indexOf('returning o.oferta_id'));
    expect(conflito).not.toMatch(/alterada_na_plataforma/);
    expect(conflito).toMatch(/is distinct from\s+\(o\.nome, o\.ativa, o\.criada_na_plataforma, o\.valor, o\.checkout_url\)/);
  });

  it('a oferta nova continua entrando com a data de alteração (só informativa)', () => {
    expect(semRegravar).toMatch(/\(oferta_id, produto_id, nome, fonte, ativa, criada_na_plataforma, alterada_na_plataforma, valor, checkout_url\)/);
  });

  it('a função continua só para o service_role', () => {
    expect(semRegravar).toMatch(/revoke all on function calendario\.guru_ofertas_sincronizar\(jsonb, jsonb, text\[\]\) from public, anon, authenticated;/);
    expect(semRegravar).toMatch(/grant execute on function calendario\.guru_ofertas_sincronizar\(jsonb, jsonb, text\[\]\) to service_role;/);
  });

  it('o desfazer volta a regravar a data de alteração', () => {
    expect(semRegravarVolta).toMatch(/alterada_na_plataforma = coalesce\(excluded\.alterada_na_plataforma, o\.alterada_na_plataforma\)/);
  });

  it('nunca toca em grupo, vencimento, dias, prioridade nem produto da oferta que já existe', () => {
    const conflito = semRegravar.slice(semRegravar.indexOf('on conflict (oferta_id) do update'), semRegravar.indexOf('returning o.oferta_id'));
    for (const coluna of ['group_id', 'data_vencimento', 'duracao_dias', 'prioridade', 'produto_id', 'fonte']) {
      expect(conflito).not.toMatch(new RegExp(`\\b${coluna}\\s*=`));
    }
  });
});
