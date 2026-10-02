// A migração 20260929160000 (pedido do dono, 29/09/2026): o histórico do
// negócio ao vivo. Conferido no texto do SQL, sem banco (o ensaio no banco
// rodou à parte, com o arquivo duas vezes, dentro de um bloco desfeito).
//
// O que mais importa: public.lead_evento entra na publicação do Realtime e
// nada mais muda. Nem a replica identity, nem grant, nem política. Se alguém
// mexer na migração para ir além disso, o teste acusa antes do banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260929160000_historico_ao_vivo.sql');

/** O SQL sem os comentários de linha, para as buscas não acharem texto de comentário. */
const semComentarios = sql.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** Os comentários, para conferir que o porquê está escrito. */
const comentarios = sql.split('\n').filter((l) => l.trimStart().startsWith('--')).join('\n');

/** O texto com os espaços juntados, para conferir sem depender da indentação. */
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();

const TRAVESSAO = String.fromCharCode(0x2014);

describe('a migração do histórico ao vivo', () => {
  it('segue o padrão: lock_timeout antes de tudo e sem travessão', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do) /m));
  });

  it('põe public.lead_evento na publicação supabase_realtime e mais nada entra nem sai', () => {
    const alteracoes = [...semComentarios.matchAll(/alter publication ([^;]*);/g)].map((m) => junto(m[1]));
    expect(alteracoes).toEqual(['supabase_realtime add table public.lead_evento']);
    expect(semComentarios).not.toMatch(/create publication|drop publication|\bset table\b|\bdrop table\b/i);
  });

  it('é idempotente: só adiciona se ainda não estiver, conferindo em pg_publication_tables', () => {
    const inicio = semComentarios.indexOf('do $$');
    expect(inicio).toBeGreaterThan(-1);
    const fim = semComentarios.indexOf('$$;', inicio + 'do $$'.length);
    expect(junto(semComentarios.slice(inicio, fim + 3))).toBe(junto(`
      do $$
      begin
        if not exists (
          select 1
            from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = 'lead_evento'
        ) then
          alter publication supabase_realtime add table public.lead_evento;
        end if;
      end
      $$;`));
    // Um bloco só: o add table não aparece fora da guarda.
    expect(semComentarios.match(/\bdo \$\$/g)).toHaveLength(1);
  });

  it('não mexe na replica identity (sem delete na tela; o filtro por lead_id vale no insert e no update)', () => {
    expect(semComentarios).not.toMatch(/replica\s+identity/i);
  });

  it('não abre porta: sem grant, revoke, política, tabela, função nem gatilho', () => {
    expect(semComentarios).not.toMatch(/\b(grant|revoke)\b/i);
    expect(semComentarios).not.toMatch(/\b(create|alter|drop)\s+(policy|table|function|trigger|or\s+replace)\b/i);
    expect(semComentarios).not.toMatch(/\b(insert\s+into|update\s+\w+\.\w+\s+set|delete\s+from|truncate)\b/i);
    // O SQL inteiro, sem os comentários, é exatamente a trava, o bloco da guarda
    // e o recarregar do schema. Qualquer comando a mais, indentado ou não (uma
    // view que lê lead_evento sem RLS, um alter role), derruba o teste.
    expect(junto(semComentarios)).toBe(junto(`
      set local lock_timeout = '5s';
      do $$
      begin
        if not exists (
          select 1
            from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = 'lead_evento'
        ) then
          alter publication supabase_realtime add table public.lead_evento;
        end if;
      end
      $$;
      notify pgrst, 'reload schema';`));
  });

  it('avisa que o execute das funções da política não pode sair do authenticated', () => {
    const texto = junto(comentarios.replace(/^\s*--\s?/gm, ''));
    // Sem o execute, o apply_rls dá erro e derruba os avisos do calendário junto.
    expect(texto).toContain('o lote inteiro do Realtime falha: os avisos do calendário param junto');
    expect(texto).toContain('nunca tirar do authenticated o execute de private.current_empresa_id() nem o de private.e_admin()');
    expect(comentarios).toContain("has_function_privilege('authenticated', 'private.current_empresa_id()', 'execute')");
    expect(comentarios).toContain("has_function_privilege('authenticated', 'private.e_admin()', 'execute')");
  });

  it('termina recarregando o schema do PostgREST (depois dele, só comentário)', () => {
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.indexOf('alter publication supabase_realtime add table public.lead_evento;'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  it('o comentário conta o porquê com a data e por que é seguro', () => {
    expect(comentarios).toContain('29/09/2026');
    expect(comentarios).toContain('Quero\n-- que apareça quando ele troca de status e quem trocou');
    // A RLS de select de lead_evento vale antes de o aviso sair; a tela busca de novo com a RLS de sempre.
    expect(comentarios).toContain('crm_leitura');
    expect(comentarios).toContain('antes de entregar');
    expect(comentarios).toContain('ela só busca o histórico de novo');
    expect(comentarios).toContain('Para desfazer: alter publication supabase_realtime drop table public.lead_evento;');
  });

  it('o comentário não promete demais: a RLS vale no insert e no update e o delete fica como risco aceito', () => {
    // O comentário como texto corrido, sem os "--" e sem as quebras de linha.
    const texto = junto(comentarios.replace(/^\s*--\s?/gm, ''));
    // O realtime.apply_rls pula a RLS no delete. A garantia solta, sem a ressalva, seria falsa.
    expect(texto).not.toMatch(/(^|[.:] )Ninguém recebe aviso de negócio de outro buffet/);
    expect(texto).toContain('No insert e no update, ninguém recebe aviso de negócio de outro buffet (o delete é a exceção');
    expect(texto).toContain('O Realtime não aplica a RLS no delete');
    expect(texto).toContain('É risco aceito.');
    expect(texto).toContain('lead_evento_negocio_fk');
    expect(texto).toContain('sem filtro, de qualquer buffet ou até sem login');
    expect(texto).toContain('Nenhum dado do negócio vai junto.');
  });
});
