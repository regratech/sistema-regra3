// A migração 20260928210000 (pedido do dono, 28/09/2026): o término entra na
// trava de "Novo lead", o tema sai, e a equipe do evento ganha dias e diária.
// Conferido no texto do SQL, sem banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coletaFaltando } from '@/lib/crm';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260928210000_negocio_termino_e_equipe.sql');
const rb = ler('supabase/migrations/ROLLBACK-20260928210000_negocio_termino_e_equipe.sql');

/** Os nomes que a função do banco devolve, na ordem em que ela os testa. */
const listaDoBanco = (texto: string) => {
  const corpo = texto.slice(texto.indexOf('create or replace function public.lead_coleta_faltando'));
  return [...corpo.slice(0, corpo.indexOf('$fn$;', corpo.indexOf('$fn$') + 4)).matchAll(/_faltando \|\| '([^']+)'::text/g)]
    .map((m) => m[1]);
};

describe('a migração do término e da equipe', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão', () => {
    for (const [nome, texto] of [['migração', sql], ['rollback', rb]] as const) {
      expect(texto, nome).not.toContain('—');
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava, nome).toBeGreaterThan(-1);
      expect(trava, nome).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|update|do) /m));
    }
  });

  it('a lista do banco é a mesma da tela, na mesma ordem: término entra, tema sai', () => {
    const doBanco = listaDoBanco(sql);
    const daTela = coletaFaltando(
      { tipo_evento_id: null, data_desejada: null, pax_estimado: null, local_evento: null }, null,
    );
    expect(doBanco).toEqual(daTela);
    expect(doBanco).toContain('horário de término');
    expect(doBanco).not.toContain('tema ou referência');
    expect(sql).toContain("if _f.hora_fim is null                          then _faltando := _faltando || 'horário de término'::text; end if;");
  });

  it('a função mantém a assinatura, o security definer e o search_path, e não vira RPC', () => {
    expect(sql).toContain('create or replace function public.lead_coleta_faltando(');
    expect(sql).toContain('security definer');
    expect(sql).toContain("set search_path to 'public'");
    expect(sql).toContain('revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text)\n  from public, anon, authenticated;');
  });

  it('dias de 1 a 60 e diária nula ou a partir de zero', () => {
    expect(sql).toContain('add column if not exists dias   integer not null default 1');
    expect(sql).toContain('add column if not exists diaria numeric(10,2)');
    expect(sql).toContain('check (dias between 1 and 60)');
    expect(sql).toContain('check (diaria >= 0)');
  });

  it('o rollback devolve a lista de 23/09 (com o tema, sem o término) e tira as colunas', () => {
    const antes = listaDoBanco(rb);
    expect(antes).toContain('tema ou referência');
    expect(antes).not.toContain('horário de término');
    expect(rb).toContain('drop column if exists diaria');
    expect(rb).toContain('drop column if exists dias');
    // As travas saem antes das colunas.
    expect(rb.indexOf('drop constraint if exists lead_equipe_dias_check'))
      .toBeLessThan(rb.indexOf('drop column if exists dias'));
  });
});
