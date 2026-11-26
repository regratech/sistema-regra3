// Cardápios (26/11/2026): o contrato da migração das tabelas dos documentos, das
// configurações e das fotos, e do bucket. Lê o SQL como texto; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261126120000_cardapios_base.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
const tudo = normal(sql);

const corpoDe = (tabela: string, proxima: string) =>
  sql.slice(sql.indexOf(`public.${tabela} (`), sql.indexOf(`public.${proxima} (`));

describe('a migração dos cardápios', () => {
  it('cria as três tabelas, sem refazer, com trava e pré-requisitos', () => {
    for (const t of ['cardapio_documento', 'cardapio_config', 'cardapio_foto']) {
      expect(sql).toContain(`create table if not exists public.${t} (`);
    }
    expect(sql).toContain("set local lock_timeout = '5s';");
    expect(sql).toContain('do $pre$');
    expect(sql).toContain("current_setting('server_version_num')::int < 150000");
    expect(sql).toContain('exige Postgres 15 ou mais novo (unique nulls not distinct)');
    for (const p of [
      'private.empresa_produtos()', 'private.pode_editar_crm()', 'private.e_admin()',
      'public.crm_touch()', 'calendario.tem_funcionalidade(text)',
    ]) expect(sql, p).toContain(p);
  });

  it('cardapio_documento tem as colunas combinadas', () => {
    const corpo = corpoDe('cardapio_documento', 'cardapio_config');
    for (const c of ['chave', 'empresa_id', 'cardapio_id', 'doc', 'publicado', 'na_lixeira_em', 'criado_em', 'atualizado_em']) {
      expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    }
    expect(tudo).toContain('chave uuid primary key default gen_random_uuid()');
    expect(tudo).toContain('empresa_id uuid references public.empresa(id) on delete restrict');
    expect(tudo).toContain('cardapio_id text not null');
    expect(tudo).toContain('doc jsonb not null');
    expect(tudo).toContain('publicado boolean not null default false');
    expect(tudo).toContain('na_lixeira_em timestamptz');
    expect(tudo).toContain("check (jsonb_typeof(doc) = 'object' and (doc ->> 'id') is not distinct from cardapio_id)");
    expect(tudo).toContain('check (not publicado or empresa_id is null)');
    expect(tudo).toContain('idx_cardapio_documento_empresa on public.cardapio_documento (empresa_id)');
    expect(sql).toContain('trg_cardapio_documento_touch before update on public.cardapio_documento');
    expect(sql).toContain('execute function public.crm_touch()');
  });

  it('o id do cardápio é único por dono, só fora da lixeira', () => {
    expect(tudo).toMatch(
      /create unique index if not exists \w+ on public\.cardapio_documento \(coalesce\(empresa_id, '00000000-0000-0000-0000-000000000000'::uuid\), cardapio_id\) where na_lixeira_em is null/,
    );
  });

  it('cardapio_config tem as chaves permitidas e o índice único por dono', () => {
    const corpo = corpoDe('cardapio_config', 'cardapio_foto');
    for (const c of ['empresa_id', 'chave', 'doc', 'atualizado_em']) expect(corpo, c).toMatch(new RegExp(`\\n  ${c}\\s`));
    expect(tudo).toContain(
      "chave text not null check (chave in ('formatos', 'itens', 'pastas', 'buffet', 'servicos', 'adicionais', 'paletas'))",
    );
    expect(tudo).toContain('doc jsonb not null');
    expect(tudo).toContain('unique nulls not distinct (empresa_id, chave)');
    expect(tudo).toContain('idx_cardapio_config_empresa on public.cardapio_config (empresa_id)');
  });

  it('cardapio_foto: o arquivo é a chave e segue o regex ARQUIVO do gerador', () => {
    expect(tudo).toContain('arquivo text primary key');
    // ARQUIVO do gerador: /^[\w-]+(\.[\w-]+)*$/ ; no Postgres, \w ASCII = [A-Za-z0-9_]
    expect(tudo).toContain("check (arquivo ~ '^[A-Za-z0-9_-]+(\\.[A-Za-z0-9_-]+)*$')");
    expect(tudo).toContain('empresa_id uuid references public.empresa(id) on delete restrict');
    expect(tudo).toContain('criado_em timestamptz not null default now()');
  });

  it('o bucket é privado, de 5 MB, só PNG, JPG e WEBP', () => {
    expect(tudo).toContain('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)');
    expect(tudo).toContain("values ('cardapios', 'cardapios', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])");
    expect(tudo).toContain('set public = false');
  });

  it('leitura dos documentos: o próprio dono, o admin e o pronto publicado da Regra 3', () => {
    expect(sql).toContain('create policy cardapio_documento_leitura on public.cardapio_documento for select to authenticated');
    expect(tudo).toContain('empresa_id = private.empresa_produtos()');
    expect(tudo).toContain('private.e_admin()');
    expect(tudo).toContain(
      "empresa_id is null and publicado and na_lixeira_em is null and doc ->> 'uso' = 'base' and calendario.tem_funcionalidade('produtos')",
    );
  });

  it('escrita: só no próprio buffet com permissão de edição; admin em tudo', () => {
    for (const t of ['cardapio_documento', 'cardapio_config', 'cardapio_foto']) {
      expect(sql).toContain(`create policy ${t}_escrita on public.${t} for all to authenticated`);
      expect(sql).toContain(`create policy ${t}_admin on public.${t} for all to authenticated`);
      expect(sql).toContain(`create policy ${t}_leitura on public.${t} for select to authenticated`);
    }
    expect(tudo).toContain('using (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(tudo).toContain('with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
    expect(tudo).toContain('with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm() and not publicado)');
    expect(tudo).toContain('using (private.e_admin()) with check (private.e_admin())');
  });

  it('config e foto do buffet não vazam: leitura só do dono ou do admin', () => {
    const fatia = (t: string) => {
      const i = sql.indexOf(`create policy ${t}_leitura`);
      return normal(sql.slice(i, sql.indexOf(';', i)));
    };
    for (const t of ['cardapio_config', 'cardapio_foto']) {
      expect(fatia(t), t).toContain('empresa_id = private.empresa_produtos() or private.e_admin()');
      expect(fatia(t), t).not.toContain('publicado');
    }
  });

  it('as fotos no storage seguem a linha de cardapio_foto, por funções do schema private', () => {
    for (const f of ['cardapio_foto_le', 'cardapio_foto_grava']) {
      expect(sql, f).toContain(`create or replace function private.${f}(p_arquivo text)`);
    }
    const fns = normal(sql.slice(sql.indexOf('function private.cardapio_foto_le'), sql.indexOf('-- 6.')));
    expect(fns).toContain('security definer');
    expect(fns).toContain("set search_path to ''");
    expect(fns).toContain('f.arquivo = p_arquivo');
    // a foto da Regra 3 só é lida se um pronto publicado, vivo, a usa
    expect(fns).toContain("f.empresa_id is null and calendario.tem_funcionalidade('produtos')");
    expect(fns).toContain('d.empresa_id is null and d.publicado and d.na_lixeira_em is null');
    expect(fns).toContain("d.doc ->> 'uso' = 'base'");
    expect(fns).toContain("jsonb_path_exists(d.doc, '$.** ? (@ == $a)', jsonb_build_object('a', p_arquivo))");
    expect(tudo).toContain('revoke all on function private.cardapio_foto_le(text), private.cardapio_foto_grava(text) from public, anon');
    expect(tudo).toContain('grant execute on function private.cardapio_foto_le(text), private.cardapio_foto_grava(text) to authenticated');
    for (const [pol, op] of [
      ['cardapios_leitura', 'select'], ['cardapios_insert', 'insert'],
      ['cardapios_update', 'update'], ['cardapios_delete', 'delete'],
    ]) {
      expect(sql).toContain(`create policy ${pol} on storage.objects for ${op} to authenticated`);
    }
    expect(tudo).toContain("bucket_id = 'cardapios' and private.cardapio_foto_le(name)");
    expect(tudo).toContain("bucket_id = 'cardapios' and private.cardapio_foto_grava(name)");
  });

  it('não deixa tomar um objeto que já existe no bucket', () => {
    const fn = normal(sql.slice(sql.indexOf('function private.cardapio_foto_sem_orfao'), sql.indexOf('-- 6.')));
    expect(fn).toContain('security definer');
    expect(fn).toContain("set search_path to ''");
    expect(fn).toContain("o.bucket_id = 'cardapios' and o.name = new.arquivo");
    expect(fn).toContain('raise exception');
    expect(tudo).toContain('before insert or update of arquivo on public.cardapio_foto');
  });

  it('liga a RLS e fecha o acesso anônimo', () => {
    for (const t of ['cardapio_documento', 'cardapio_config', 'cardapio_foto']) {
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
    }
    expect(tudo).toContain(
      'revoke all on public.cardapio_documento, public.cardapio_config, public.cardapio_foto from anon',
    );
    expect(tudo).toContain(
      'grant select, insert, update, delete on public.cardapio_documento, public.cardapio_config, public.cardapio_foto to authenticated',
    );
  });

  it('só acrescenta: não mexe nas tabelas antigas nem apaga nada', () => {
    expect(sql).not.toMatch(/alter table public\.(prec_|prod_|cad_)/i);
    expect(sql).not.toMatch(/^\s*drop table/im);
    expect(sql).not.toMatch(/drop column/i);
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(sql).toContain('-- Conferência (rodar à mão):');
    expect(sql).toContain('pg_policies');
  });
});

describe('os dollar-quotes do SQL', () => {
  for (const [nome, texto] of [['migração', sql], ['ROLLBACK', rollback]] as const) {
    it(`${nome}: todo $...$ é válido, abre e fecha em pares, e não há $ solto`, () => {
      const codigo = texto.split('\n').filter((l) => !/^\s*--/.test(l));
      expect(codigo.filter((l) => /\bas \$\s*$/i.test(l)), 'lone $').toEqual([]);
      const contagem = new Map<string, number>();
      for (const l of codigo) {
        for (const m of l.matchAll(/\$[A-Za-z_]*\$/g)) contagem.set(m[0], (contagem.get(m[0]) ?? 0) + 1);
      }
      expect(contagem.size).toBeGreaterThan(0);
      for (const [tag, n] of contagem) expect(n % 2, `${tag} sem par`).toBe(0);
    });
  }

  it('o corpo da função do trigger usa um dollar-quote com nome', () => {
    expect(sql).toContain('as $fn$');
    expect(sql).toContain('$fn$;');
  });

  it('documenta a ordem de apagar a foto: objeto antes da linha', () => {
    expect(normal(sql)).toContain('apague o objeto do Storage ANTES da linha de -- cardapio_foto');
  });
});

describe('o ROLLBACK dos cardápios', () => {
  it('avisa que apaga dado, derruba tabelas, políticas e funções', () => {
    expect(rollback).toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    for (const t of ['cardapio_documento', 'cardapio_config', 'cardapio_foto']) {
      expect(rollback).toContain(`drop table if exists public.${t};`);
    }
    for (const p of ['cardapios_leitura', 'cardapios_insert', 'cardapios_update', 'cardapios_delete']) {
      expect(rollback).toContain(`drop policy if exists ${p} on storage.objects;`);
    }
    expect(rollback).toContain('drop function if exists private.cardapio_foto_le(text)');
    expect(rollback).toContain('drop function if exists private.cardapio_foto_grava(text)');
  });

  it('o bucket só sai se estiver vazio, e as políticas saem antes das tabelas', () => {
    expect(normal(rollback)).toContain(
      "delete from storage.buckets where id = 'cardapios' and not exists (select 1 from storage.objects where bucket_id = 'cardapios')",
    );
    expect(rollback.indexOf('drop policy if exists cardapios_leitura')).toBeLessThan(rollback.indexOf('drop table if exists public.cardapio_foto'));
    expect(rollback.indexOf('drop table if exists public.cardapio_foto')).toBeLessThan(rollback.indexOf('drop function if exists private.cardapio_foto_le'));
  });

  it('uma falha ao apagar o bucket só avisa, e a função do trigger sai', () => {
    const n = normal(rollback);
    expect(n).toContain('do $bucket$ begin delete from storage.buckets');
    expect(n).toContain('exception when others then raise warning');
    expect(n).toContain('painel do Storage');
    expect(rollback).toContain('drop function if exists private.cardapio_foto_sem_orfao()');
  });

  it('não encosta nas tabelas antigas', () => {
    expect(rollback).not.toMatch(/drop table[^\n]*(prod_|prec_|cad_)/i);
  });
});
