// A migração 20261001150000 (rodada 2 da central de conversas, 01/10/2026):
// troca de número livre, foto do contato, edição cifrada e a fila sem o ruído
// do protocolo do WhatsApp. Conferido no texto do SQL, sem banco, no padrão de
// central-conversas-migracao.test.ts.
//
// O que mais importa: as conversas de cada número do buffet ficam separadas
// (as uniques passam a ser por número), o segredo das mensagens nunca chega à
// tela, as colunas novas continuam legíveis pela tela e a limpeza da fila só
// apaga ruído.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261001150000_central_conversas_troca_e_foto.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261001150000_central_conversas_troca_e_foto.sql');
const agendador = ler('supabase/agendador/whatsapp.sql');

const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
const semComentarios = tirarComentarios(sql);
const TRAVESSAO = String.fromCharCode(0x2014);

/** O corpo inteiro de uma função, do "create" até o "$fn$;" que a fecha. */
function funcao(nome: string): string {
  const inicio = sql.indexOf(`create or replace function ${nome}(`);
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  return sql.slice(inicio, sql.indexOf('$fn$;', inicio) + 5);
}
const cabecalho = (bloco: string) => bloco.slice(0, bloco.indexOf('$fn$'));

describe('a migração da troca de número e da foto', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão, recarrega o PostgREST no fim', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do) /m));
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.lastIndexOf('$trava$;'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  it('o admin da Regra 3 não tem caminho especial', () => {
    expect(sql).not.toContain('e_admin');
    expect(semComentarios).not.toMatch(/has_role/);
  });

  it('confere antes que a 20260930200000 está aplicada', () => {
    const pre = sql.slice(sql.indexOf('do $pre$'), sql.indexOf('$pre$;'));
    expect(pre).toContain("to_regclass('public.whatsapp_conversa') is null");
    expect(pre).toContain("to_regprocedure('private.empresa_conversas()') is null");
    expect(pre).toContain("raise exception 'Aplique antes: %'");
  });

  describe('cada número do buffet com as suas conversas', () => {
    it('telefone_do_buffet not null com o vazio de padrão (a unique comum funciona e o on conflict acha)', () => {
      expect(sql).toContain("add column if not exists telefone_do_buffet text not null default '';");
      expect(sql).toContain("check (telefone_do_buffet = '' or telefone_do_buffet ~ '^[0-9]{5,15}$')");
    });

    it('a conversa que nasce sem o número do buffet fica com o gravado (a entrada antiga não manda a coluna)', () => {
      const bloco = funcao('private.whatsapp_conversa_numero_do_buffet');
      expect(cabecalho(bloco)).toContain('returns trigger');
      expect(cabecalho(bloco)).toContain('security definer');
      expect(cabecalho(bloco)).toContain("set search_path = ''");
      expect(bloco).toContain("if coalesce(new.telefone_do_buffet, '') = '' then");
      expect(bloco).toContain('(select n.telefone from public.whatsapp_numero n where n.id = new.numero_id)');
      expect(sql).toContain('revoke execute on function private.whatsapp_conversa_numero_do_buffet() from public, anon, authenticated;');
      expect(sql).toMatch(/before insert on public\.whatsapp_conversa\n\s+for each row execute function private\.whatsapp_conversa_numero_do_buffet\(\);/);
      expect(rollback).toContain('drop function if exists private.whatsapp_conversa_numero_do_buffet();');
    });

    it('as conversas que existem ficam no número gravado agora, só as vazias', () => {
      expect(semComentarios).toMatch(/update public\.whatsapp_conversa c\s+set telefone_do_buffet = n\.telefone\s+from public\.whatsapp_numero n\s+where n\.id = c\.numero_id\s+and c\.telefone_do_buffet = ''/);
      // O preenchimento vem antes das uniques novas.
      expect(sql.indexOf('set telefone_do_buffet = n.telefone')).toBeLessThan(sql.indexOf('add constraint whatsapp_conversa_telefone_por_numero'));
    });

    it('as uniques de telefone e de lid passam a ser por número do buffet (os nomes antigos saem)', () => {
      expect(sql).toContain('alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_telefone_unico;');
      expect(sql).toContain('alter table public.whatsapp_conversa drop constraint if exists whatsapp_conversa_lid_unico;');
      expect(sql).toContain('add constraint whatsapp_conversa_telefone_por_numero unique (numero_id, telefone_do_buffet, telefone);');
      expect(sql).toContain('add constraint whatsapp_conversa_lid_por_numero unique (numero_id, telefone_do_buffet, lid);');
      // Nada de índice de expressão (o on conflict do PostgREST não alcança).
      expect(semComentarios).not.toMatch(/coalesce\(telefone_do_buffet/);
    });

    it('o índice da lista ganha o número do buffet', () => {
      expect(sql).toContain('drop index if exists public.idx_whatsapp_conversa_lista;');
      expect(sql).toContain('on public.whatsapp_conversa (empresa_id, telefone_do_buffet, ultima_mensagem_em desc nulls last, id desc);');
    });
  });

  it('a foto do contato: URL, vencimento e última busca; só https', () => {
    expect(sql).toMatch(/add column if not exists foto_url text,\s+add column if not exists foto_expira_em timestamptz,\s+add column if not exists foto_buscada_em timestamptz;/);
    expect(sql).toContain("check (foto_url is null or (foto_url ~ '^https://' and char_length(foto_url) <= 2048))");
  });

  it('a mensagem ganha a marca de editada sem o texto novo', () => {
    expect(sql).toContain('add column if not exists editada_sem_texto boolean not null default false;');
  });

  describe('o segredo das mensagens (só o servidor)', () => {
    const tabela = sql.slice(sql.indexOf('create table if not exists public.whatsapp_mensagem_segredo ('), sql.indexOf('\n);', sql.indexOf('create table if not exists public.whatsapp_mensagem_segredo (')) + 3);

    it('uma linha por mensagem, que sai com ela; só base64 de 32 bytes', () => {
      expect(tabela).toContain('mensagem_id uuid primary key references public.whatsapp_mensagem(id) on delete cascade');
      expect(tabela).toContain('empresa_id  uuid not null');
      expect(tabela).toContain('segredo     text not null');
      expect(tabela).toContain("check (segredo ~ '^[A-Za-z0-9+/]{43}=$')");
      expect(sql).toContain('on public.whatsapp_mensagem_segredo (criado_em);');
    });

    it('RLS ligada, sem política e sem grant para a tela', () => {
      expect(sql).toContain('alter table public.whatsapp_mensagem_segredo enable row level security;');
      expect(sql).toContain('revoke all on public.whatsapp_mensagem_segredo from public, anon, authenticated;');
      expect(semComentarios).not.toMatch(/create policy/);
      expect(semComentarios).not.toMatch(/grant [^;]* on public\.whatsapp_mensagem_segredo to [^;]*(authenticated|anon)/);
      const trava = sql.slice(sql.indexOf('do $trava$'), sql.indexOf('$trava$;'));
      expect(trava).toContain("has_table_privilege('authenticated', 'public.whatsapp_mensagem_segredo', 'select')");
      expect(trava).toContain('relrowsecurity');
    });

    it('o buffet carimbado pela mensagem, num gatilho que não vira RPC', () => {
      const bloco = funcao('private.whatsapp_segredo_pela_mensagem');
      expect(cabecalho(bloco)).toContain('returns trigger');
      expect(cabecalho(bloco)).toContain('security definer');
      expect(cabecalho(bloco)).toContain("set search_path = ''");
      expect(bloco).toContain('select m.empresa_id into _empresa from public.whatsapp_mensagem m where m.id = new.mensagem_id;');
      expect(bloco).toContain('new.empresa_id := _empresa;');
      expect(sql).toContain('revoke execute on function private.whatsapp_segredo_pela_mensagem() from public, anon, authenticated;');
      expect(sql).toMatch(/before insert or update on public\.whatsapp_mensagem_segredo\n\s+for each row execute function private\.whatsapp_segredo_pela_mensagem\(\);/);
    });
  });

  it('sem a trava: numero_diferente vira desconectado sem motivo (o status fica no check)', () => {
    expect(semComentarios).toMatch(/update public\.whatsapp_numero\s+set status = 'desconectado', status_motivo = null, status_em = now\(\)\s+where status = 'numero_diferente';/);
    // O check do status não é mexido.
    expect(semComentarios).not.toMatch(/whatsapp_numero_status_check/);
  });

  it('a RPC dos números: o buffet de quem chama, nunca de parâmetro; execute só para authenticated', () => {
    const bloco = funcao('public.whatsapp_numeros_do_buffet');
    expect(bloco).toContain('returns table (telefone text, atual boolean, conversas bigint, ultima_mensagem_em timestamptz)');
    expect(cabecalho(bloco)).toContain('security definer');
    expect(cabecalho(bloco)).toContain("set search_path to 'public'");
    expect(bloco).toContain('select private.empresa_conversas() as empresa_id');
    expect(bloco).toContain('public.whatsapp_numeros_do_buffet()');
    expect(sql).toContain('revoke execute on function public.whatsapp_numeros_do_buffet() from public, anon;');
    expect(sql).toContain('grant execute on function public.whatsapp_numeros_do_buffet() to authenticated;');
  });

  it('nenhum grant de escrita para a tela', () => {
    expect(semComentarios).not.toMatch(/grant[^;]*\b(insert|update|delete|truncate|all)\b[^;]*to[^;]*\b(authenticated|anon)\b/i);
  });

  describe('a fila sem o ruído', () => {
    it('só apaga da fila: nenhuma mensagem, conversa ou número some', () => {
      const deletes = [...semComentarios.matchAll(/delete from ([\w.]+)/g)].map((m) => m[1]);
      expect(deletes).toEqual(['public.whatsapp_entrada']);
    });

    it('apaga o MESSAGES_EDITED que não é edição nem apagada, e o protocolo interno em qualquer evento', () => {
      const bloco = semComentarios.slice(semComentarios.indexOf('delete from public.whatsapp_entrada'));
      expect(bloco).toContain("e.evento = 'MESSAGES_EDITED'");
      // Só a linha com o tipo preenchido: a edição sem tipo fica.
      expect(bloco).toContain("nullif(e.corpo -> 'data' ->> 'type', '') is not null");
      expect(bloco).toContain("not in ('REVOKE', 'MESSAGE_EDIT', '0', '14')");
      for (const campo of ['keyData', 'appStateSyncKeyShare', 'historySyncNotification', 'peerDataOperationRequestResponseMessage']) {
        expect(bloco, campo).toContain(`jsonb_path_exists(e.corpo, 'strict $.**.${campo}')`);
      }
    });
  });

  it('a trava final confere que a tela lê as colunas novas', () => {
    const trava = sql.slice(sql.indexOf('do $trava$'), sql.indexOf('$trava$;'));
    for (const [t, c] of [['whatsapp_conversa', 'telefone_do_buffet'], ['whatsapp_conversa', 'foto_url'],
      ['whatsapp_conversa', 'foto_expira_em'], ['whatsapp_conversa', 'foto_buscada_em'], ['whatsapp_mensagem', 'editada_sem_texto']]) {
      expect(trava, c).toContain(`has_column_privilege('authenticated', 'public.${t}', '${c}', 'select')`);
    }
  });
});

describe('o rollback da troca de número e da foto', () => {
  const semComentariosRb = tirarComentarios(rollback);

  it('desfaz tudo, sem cascade e sem travessão', () => {
    expect(rollback).toContain('drop function if exists public.whatsapp_numeros_do_buffet();');
    expect(rollback).toContain('drop table if exists public.whatsapp_mensagem_segredo;');
    expect(rollback).toContain('drop function if exists private.whatsapp_segredo_pela_mensagem();');
    expect(rollback).toContain('alter table public.whatsapp_mensagem drop column if exists editada_sem_texto;');
    for (const coluna of ['foto_url', 'foto_expira_em', 'foto_buscada_em', 'telefone_do_buffet']) {
      expect(rollback, coluna).toContain(`drop column if exists ${coluna}`);
    }
    expect(rollback).toContain('add constraint whatsapp_conversa_telefone_unico unique (numero_id, telefone);');
    expect(rollback).toContain('add constraint whatsapp_conversa_lid_unico unique (numero_id, lid);');
    expect(rollback).toContain('on public.whatsapp_conversa (empresa_id, ultima_mensagem_em desc nulls last, id desc);');
    expect(semComentariosRb).not.toMatch(/cascade/i);
    expect(rollback).not.toContain(TRAVESSAO);
  });

  it('para antes se o mesmo contato tem conversa em dois números do buffet', () => {
    const pre = rollback.slice(rollback.indexOf('do $pre$'), rollback.indexOf('$pre$;'));
    expect(pre).toContain('having count(*) > 1');
    expect(pre).toContain('raise exception');
    expect(rollback.indexOf('do $pre$')).toBeLessThan(rollback.indexOf('drop column if exists telefone_do_buffet'));
  });

  it('a limpeza diária volta a não citar a tabela que sai', () => {
    const cron = rollback.slice(rollback.indexOf('do $cron$'), rollback.indexOf('$cron$;'));
    expect(cron).toContain("perform cron.schedule(\n      'whatsapp-limpeza',");
    expect(cron).not.toContain('whatsapp_mensagem_segredo');
  });
});

describe('o agendador depois da rodada 2', () => {
  it('a limpeza apaga o segredo das mensagens com mais de 30 dias', () => {
    const job = tirarComentarios(agendador).slice(tirarComentarios(agendador).indexOf("'whatsapp-limpeza',"));
    expect(job).toContain("delete from public.whatsapp_mensagem_segredo where criado_em < now() - interval '30 days';");
  });

  it('diz que o bloco D roda de novo depois da migração', () => {
    expect(agendador).toContain('DEPOIS DA MIGRAÇÃO 20261001150000');
    expect(agendador).toContain('rode de novo SÓ o\n-- bloco D');
    expect(agendador).not.toContain(TRAVESSAO);
  });
});
