// A migração 20261005200000 (pedido do dono, 05/10/2026): as ofertas novas do
// Guru e do Kirvano aparecem na aba Ofertas ANTES da primeira venda. Conferido
// no texto dos três SQL, sem banco (o ensaio no banco rodou à parte, com a
// migração duas vezes, o roteiro inteiro e o ROLLBACK, dentro de um bloco
// desfeito).
//
// O que mais importa: a busca no Guru e o link do Kirvano nunca mexem no grupo,
// no vencimento, nos dias, na prioridade nem no produto de uma oferta que já
// existe (é isso que decide o acesso de quem comprou), as RPCs internas só
// abrem para o service_role, e as três correções da crítica de 05/10/2026
// continuam no lugar: oferta sem nome no diálogo do grupo, "tem venda" que
// enxerga o order bump, e o corte das ofertas antigas.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261005200000_ofertas_antes_da_venda.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261005200000_ofertas_antes_da_venda.sql');
const agendador = ler('supabase/agendador/guru-ofertas.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O texto sem os comentários de linha, para as buscas não acharem texto de comentário. */
const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** O texto com os espaços juntados, para conferir sem depender da indentação. */
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();

/** O create function inteiro, do "create" até o fechamento do corpo ($$; ou $function$;). */
function funcao(texto: string, nome: string): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function calendario\\.${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const as = texto.slice(inicio).search(/\nas (\$[a-z]*\$)/);
  const tag = texto.slice(inicio + as).match(/\nas (\$[a-z]*\$)/)![1];
  const abre = inicio + as + texto.slice(inicio + as).indexOf(tag);
  const fecha = texto.indexOf(`${tag};`, abre + tag.length);
  if (fecha < 0) throw new Error(`função ${nome} sem o fechamento ${tag};`);
  return texto.slice(inicio, fecha + tag.length + 1);
}

/** O "do update set ..." de um upsert, até o where ou o ponto e vírgula. */
function doUpdate(bloco: string, conflito: string): string {
  const i = bloco.indexOf(`on conflict (${conflito}) do update`);
  if (i < 0) throw new Error(`upsert por ${conflito} não encontrado`);
  const resto = tirarComentarios(bloco.slice(i));
  const fim = resto.search(/\bwhere\b|;/);
  return resto.slice(0, fim);
}

/** As mensagens de erro (raise exception '...') de um texto. */
const mensagens = (t: string) => [...t.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1]);

const TRAVESSAO = String.fromCharCode(0x2014);
const BUMP = 'kirvano:50db6f54-ca34-4e08-a7e3-ec711236620d';

const INTERNAS = [
  'guru_instante_da_api(text)',
  'guru_oferta_recente(timestamptz, timestamptz)',
  'guru_ofertas_com_venda()',
  'guru_oferta_nova(timestamptz, timestamptz)',
  'guru_ofertas_segredo_confere(text)',
  'guru_ofertas_sinc_comecar(text)',
  'guru_ofertas_sinc_terminar(uuid, text, boolean, jsonb, text)',
  'guru_ofertas_sincronizar(jsonb, jsonb, text[])',
];
const DA_TELA = [
  'guru_oferta_kirvano_adicionar(text, text, text, text, numeric)',
  'guru_oferta_kirvano_remover(text)',
];
const COLUNAS_NOVAS = ['fonte', 'ativa', 'criada_na_plataforma', 'alterada_na_plataforma', 'valor', 'checkout_url'];
const INTOCAVEIS = ['group_id', 'data_vencimento', 'duracao_dias', 'prioridade', 'produto_id', 'fonte'];

describe('a migração das ofertas antes da primeira venda', () => {
  it('segue o padrão: lock_timeout antes de tudo e sem travessão nos três arquivos', () => {
    for (const texto of [sql, rollback]) {
      expect(texto).not.toContain(TRAVESSAO);
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava).toBeGreaterThan(-1);
      expect(trava).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do|comment) /m));
    }
    expect(agendador).not.toContain(TRAVESSAO);
  });

  it('termina recarregando o schema do PostgREST (depois dele, só comentário)', () => {
    for (const texto of [sql, rollback]) {
      const i = texto.lastIndexOf("notify pgrst, 'reload schema';");
      expect(i).toBeGreaterThan(-1);
      expect(texto.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
    }
  });

  it('as colunas novas nascem com default e as 14 linhas de hoje não recebem update', () => {
    const s = tirarComentarios(sql);
    expect(s).toContain("add column if not exists fonte text not null default 'venda'");
    expect(s).toContain('add column if not exists ativa boolean not null default true');
    for (const c of COLUNAS_NOVAS) expect(s).toMatch(new RegExp(`add column if not exists ${c} `));
    expect(s).toContain("check (fonte in ('venda', 'api', 'manual'))");
    expect(s).toContain("check (checkout_url is null or checkout_url ~ '^https://')");
    // Nenhum update solto na tabela das ofertas fora das funções: as linhas de
    // hoje ficam com o default.
    const foraDasFuncoes = s.replace(/\nas (\$[a-z]*\$)[\s\S]*?\1;/g, '');
    expect(foraDasFuncoes).not.toMatch(/update calendario\.guru_ofertas\b/);
  });

  it('a busca no Guru e o link do Kirvano nunca mexem em grupo, vencimento, dias, prioridade, produto nem fonte', () => {
    const sinc = funcao(sql, 'guru_ofertas_sincronizar');
    const kirvano = funcao(sql, 'guru_oferta_kirvano_adicionar');
    for (const set of [doUpdate(sinc, 'oferta_id'), doUpdate(kirvano, 'oferta_id')]) {
      expect(set).toMatch(/do update\s+set/);
      for (const c of INTOCAVEIS) expect(set).not.toMatch(new RegExp(`\\b${c}\\b`));
    }
    // O produto: só o nome (e o carimbo da mudança).
    for (const set of [doUpdate(sinc, 'produto_id'), doUpdate(kirvano, 'produto_id')]) {
      expect(junto(set)).toMatch(/do update set nome = excluded\.nome, atualizado_em = now\(\)\s*$/);
    }
    // Nem o update de desativar toca em outra coluna.
    expect(junto(tirarComentarios(sinc))).toContain('update calendario.guru_ofertas o set ativa = false where o.ativa');
  });

  it('a busca no Guru só grava id do Guru (uuid em minúsculas, oferta e produto) e só desativa com leitura completa', () => {
    const sinc = tirarComentarios(funcao(sql, 'guru_ofertas_sincronizar'));
    expect(sinc).toContain("c_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';");
    expect(sinc).toContain("lower(btrim(x ->> 'oferta_id'))");
    expect(sinc).toContain("lower(btrim(x ->> 'produto_id'))");
    expect(junto(sinc)).toContain('where e.oferta_id ~ c_uuid and e.produto_id ~ c_uuid');
    // Revisão final: leitura completa = a função mandou a lista dos completos
    // (o produto recusado fica fora dela e não trava a leitura para sempre).
    expect(junto(sinc)).toContain('v_completa := cardinality(v_completos) > 0;');
    // Desativa só com leitura completa, só com ids que casam com venda e só no
    // produto que veio com oferta nesta leitura (lista vazia não desliga nada).
    expect(junto(sinc)).toMatch(/if v_completa and v_casam > 0 then update calendario\.guru_ofertas o set ativa = false/);
    expect(junto(sinc)).toContain('and o.produto_id = any (v_completos) and o.produto_id in (select e.produto_id from jsonb_to_recordset(v_ofer) e(produto_id text)) and not (o.oferta_id = any (v_ids));');
    // Ids que não batem com nenhuma venda numa leitura completa: nada é gravado.
    expect(junto(sinc)).toContain('if v_completa and cardinality(v_ids) >= 20 and v_casam = 0 then raise exception');
    // A data de alteração aceita o nome do contrato e os dois parecidos.
    expect(sinc).toContain("coalesce(x ->> 'alterada_em', x ->> 'atualizada_em', x ->> 'updated_at')");
  });

  it('o catálogo devolve as 12 colunas de antes, na mesma ordem, e as novas no fim', () => {
    const cat = funcao(sql, 'guru_ofertas_do_catalogo');
    const retorno = junto(cat.slice(cat.indexOf('returns table('), cat.indexOf(')\nlanguage')));
    const colunas = retorno.replace('returns table(', '').split(',').map((c) => c.trim().split(' ')[0]);
    expect(colunas).toEqual([
      'oferta_id', 'nome', 'produto_id', 'produto_nome',
      'vendas', 'ultima_venda', 'group_id', 'vendas_pagas',
      'origem', 'primeira_venda_paga', 'ultima_venda_paga', 'data_vencimento',
      'fonte', 'sem_vendas', 'ativa', 'criada_na_plataforma',
      'adicionada_em', 'valor', 'checkout_url',
      'vendas_como_item', 'alterada_na_plataforma',
    ]);
    // Mudou o tipo de retorno: drop antes do create.
    expect(sql.indexOf('drop function if exists calendario.guru_ofertas_do_catalogo();'))
      .toBeLessThan(sql.indexOf('create function calendario.guru_ofertas_do_catalogo()'));
  });

  it('o catálogo só abre para o admin, nos dois ramos e na conta das vendas', () => {
    const cat = tirarComentarios(funcao(sql, 'guru_ofertas_do_catalogo'));
    expect(cat.match(/calendario\.has_role\(auth\.uid\(\), 'admin'\)/g)).toHaveLength(3);
    expect(cat).toContain('security definer');
  });

  it('o ramo das cadastradas: sem linha em guru_vendas e só o que deve aparecer', () => {
    const cat = junto(tirarComentarios(funcao(sql, 'guru_ofertas_do_catalogo')));
    expect(cat).toContain('not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)');
    expect(cat).toContain(junto(`
      and (c.oferta_id is not null
           or o.group_id is not null
           or o.data_vencimento is not null
           or (o.ativa
               and (o.fonte <> 'api'
                    or calendario.guru_oferta_recente(o.criada_na_plataforma, o.alterada_na_plataforma))))`));
    // sem_vendas é "nenhuma venda de nenhum jeito", não "fora de guru_vendas".
    expect(cat).toContain('o.fonte, c.oferta_id is null, o.ativa');
    expect(cat).toContain('from calendario.guru_ofertas_com_venda() c');
  });

  it('correção 1: oferta sem nome no diálogo do grupo vira texto vazio e não apaga o nome gravado', () => {
    const nova = funcao(sql, 'guru_ofertas_do_grupo_definir');
    const velha = funcao(rollback, 'guru_ofertas_do_grupo_definir');
    expect(nova).toContain("select x->>'id', x->>'produto_id', coalesce(nullif(btrim(x->>'nome'), ''), ''), p_group_id, now(), now()");
    expect(nova).toContain("nome = coalesce(nullif(btrim(excluded.nome), ''), calendario.guru_ofertas.nome),");
    // O resto é a definição viva de 05/10/2026, linha por linha (o ROLLBACK a guarda).
    expect(velha).toContain("select x->>'id', x->>'produto_id', x->>'nome', p_group_id, now(), now()");
    expect(velha).toContain('nome = coalesce(excluded.nome, calendario.guru_ofertas.nome),');
    const comoAntes = junto(tirarComentarios(nova)
      .replace("coalesce(nullif(btrim(x->>'nome'), ''), '')", "x->>'nome'")
      .replace("coalesce(nullif(btrim(excluded.nome), ''), calendario.guru_ofertas.nome)", 'coalesce(excluded.nome, calendario.guru_ofertas.nome)'));
    expect(comoAntes).toBe(junto(tirarComentarios(velha)));
  });

  it('correção 2: "tem venda" enxerga guru_vendas, o evento (principal e item), o direito e a pendência aberta', () => {
    const cv = junto(tirarComentarios(funcao(sql, 'guru_ofertas_com_venda')));
    expect(cv).toContain('from calendario.guru_vendas v');
    expect(cv).toContain("select e.payload #>> '{product,offer,id}', null from calendario.guru_eventos e");
    expect(cv).toContain("when 'string' then i ->> 'offer' when 'object' then i -> 'offer' ->> 'id'");
    expect(cv).toContain('from calendario.guru_direitos d');
    expect(cv).toContain("where p.situacao = 'aberta'");
    expect(cv).toContain("p.sugestao -> 'ofertas'");
    // E vale onde decide: catálogo, ofertas novas da busca, adicionar e remover.
    for (const nome of ['guru_ofertas_do_catalogo', 'guru_ofertas_sincronizar', 'guru_oferta_kirvano_adicionar', 'guru_oferta_kirvano_remover']) {
      expect(funcao(sql, nome)).toContain('calendario.guru_ofertas_com_venda()');
    }
    // O remover não confere mais só guru_vendas e guru_direitos.
    const rem = junto(tirarComentarios(funcao(sql, 'guru_oferta_kirvano_remover')));
    expect(rem).toContain("if v_linha.fonte <> 'manual' or exists (select 1 from calendario.guru_ofertas_com_venda() c where c.oferta_id = p_oferta_id) then");
    // O comentário conta o caso que motivou: o bump vivo.
    expect(sql).toContain('kirvano:50db6f54');
    expect(BUMP.startsWith('kirvano:50db6f54')).toBe(true);
  });

  it('correção 5: oferta da busca sem venda só aparece criada ou alterada nos últimos 60 dias', () => {
    const recente = junto(tirarComentarios(funcao(sql, 'guru_oferta_recente')));
    expect(recente).toContain("select coalesce(greatest(p_criada, p_alterada) >= now() - interval '60 days', false);");
  });

  it('revisão final: as ofertas novas que a busca anuncia são as do selo Nova da tela (30 dias, dia de Brasília)', () => {
    const nova = junto(tirarComentarios(funcao(sql, 'guru_oferta_nova')));
    expect(nova).toContain("select coalesce((greatest(p_criada, p_alterada) at time zone 'America/Sao_Paulo')::date >= (now() at time zone 'America/Sao_Paulo')::date - 30, false);");
    const sinc = junto(tirarComentarios(funcao(sql, 'guru_ofertas_sincronizar')));
    // Ativa, nova, sem venda e que antes não era nova (inserida agora, ou
    // relançada ou reativada no Guru).
    expect(sinc).toContain('where g.ativa and calendario.guru_oferta_nova(g.criada_na_plataforma, g.alterada_na_plataforma)');
    expect(sinc).toContain('and not exists (select 1 from com_venda c where c.oferta_id = g.oferta_id)');
    expect(sinc).toContain('and (g.inserida or not exists (select 1 from antes a where a.oferta_id = g.oferta_id and a.ativa and calendario.guru_oferta_nova(a.criada_na_plataforma, a.alterada_na_plataforma)))');
    // A foto de antes é lida no mesmo comando do insert.
    expect(sinc).toContain('antes as materialized ( select o.oferta_id, o.ativa, o.criada_na_plataforma, o.alterada_na_plataforma from calendario.guru_ofertas o where o.oferta_id = any (v_ids) )');
    // A tela usa o mesmo número.
    expect(ler('src/lib/ofertas.ts')).toContain('export const DIAS_DE_OFERTA_NOVA = 30;');
  });

  it('as RPCs internas só abrem para o service_role; as do Kirvano para o authenticated; o catálogo como antes', () => {
    const s = junto(tirarComentarios(sql));
    for (const f of INTERNAS) {
      expect(s).toContain(`revoke all on function calendario.${f} from public, anon, authenticated;`);
      expect(s).toContain(`grant execute on function calendario.${f} to service_role;`);
      expect(s).not.toMatch(new RegExp(`grant execute on function calendario\\.${escapar(f)} to [^;]*\\b(authenticated|anon)\\b`));
    }
    for (const f of DA_TELA) {
      expect(s).toContain(`revoke all on function calendario.${f} from public, anon;`);
      expect(s).toContain(`grant execute on function calendario.${f} to authenticated;`);
      // E o admin é conferido dentro.
      const nome = f.slice(0, f.indexOf('('));
      expect(funcao(sql, nome)).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then");
    }
    expect(s).toContain('revoke execute on function calendario.guru_ofertas_do_catalogo() from public, anon;');
    expect(s).toContain('grant execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;');
    // A tabela de estado: o admin lê pela política; só o service_role grava.
    expect(s).toContain('revoke all on calendario.guru_ofertas_sincronizacao from public, anon, authenticated;');
    expect(s).toContain('grant select on calendario.guru_ofertas_sincronizacao to authenticated;');
    expect(s).toContain('grant select, insert, update on calendario.guru_ofertas_sincronizacao to service_role;');
    expect(s).toContain("for select to authenticated using ((select calendario.has_role(auth.uid(), 'admin'::calendario.app_role)));");
  });

  it('o segredo do agendador é conferido contra o Vault, e só o segredo cru abre a porta', () => {
    const f = junto(tirarComentarios(funcao(sql, 'guru_ofertas_segredo_confere')));
    expect(f).toContain("where s.name = 'guru_ofertas_secret'");
    expect(f).toContain("sha256(convert_to(p_segredo, 'UTF8')) = sha256(convert_to(v_esperado, 'UTF8'))");
    // O hash do segredo não vale como senha (revisão final de 05/10/2026).
    expect(f).not.toContain('encode(sha256');
    expect(f).toContain("return 'sem_segredo';");
  });

  it('as mensagens de erro seguem as regras de escrita', () => {
    const todas = mensagens(sql);
    expect(todas).toEqual(expect.arrayContaining([
      'Origem inválida.',
      'Nenhuma oferta lida no Guru casou com as vendas: nada foi gravado.',
      'Apenas administradores podem adicionar ofertas.',
      'O link não traz o código da oferta do Kirvano.',
      'Escolha o produto do Kirvano desta oferta.',
      'Valor inválido.',
      'Apenas administradores podem remover ofertas.',
      'Oferta não encontrada.',
      'Só dá para remover a oferta do Kirvano adicionada pelo link e ainda sem vendas.',
    ]));
    for (const m of todas) {
      expect(m).not.toContain(TRAVESSAO);
      expect(m).not.toMatch(/, e /);
    }
  });

  it('o ROLLBACK derruba o que a migração criou e volta o catálogo de 12 colunas', () => {
    const r = junto(tirarComentarios(rollback));
    for (const f of [...INTERNAS, ...DA_TELA]) {
      expect(r).toContain(`drop function if exists calendario.${f.replace(/, /g, ', ')};`);
    }
    expect(r).toContain('drop table if exists calendario.guru_ofertas_sincronizacao;');
    for (const c of COLUNAS_NOVAS) expect(r).toContain(`drop column if exists ${c}`);
    const cat = funcao(rollback, 'guru_ofertas_do_catalogo');
    expect(junto(cat)).toContain('origem text, primeira_venda_paga timestamptz, ultima_venda_paga timestamptz, data_vencimento date)');
    expect(cat).not.toContain('sem_vendas');
    expect(r).toContain('grant execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;');
    // O comentário volta junto (drop e create o perdem), contando o ramo novo.
    expect(rollback).toContain("'Tela (admin). Ofertas que já venderam, da mais recente para a mais antiga, com plataforma, vendas pagas, primeira e última venda paga, grupo e vencimento. No fim, as que têm grupo ou vencimento e ainda não venderam (ROLLBACK de 20261005200000).'");
    // As regras divididas saem depois do catálogo que as usava.
    expect(rollback.indexOf('drop function if exists calendario.guru_ofertas_com_venda();'))
      .toBeGreaterThan(rollback.indexOf('create function calendario.guru_ofertas_do_catalogo()'));
    // O agendador sai junto, se existir.
    expect(r).toContain("perform cron.unschedule('guru-ofertas');");
  });

  it('o ROLLBACK segura no catálogo as ofertas com grupo ou vencimento que ainda não venderam', () => {
    // Sem esse ramo, o primeiro Salvar do diálogo do grupo tiraria o grupo
    // delas em silêncio (revisão final de 05/10/2026).
    const cat = junto(tirarComentarios(funcao(rollback, 'guru_ofertas_do_catalogo')));
    expect(cat).toContain('union all');
    expect(cat).toContain('and (o.group_id is not null or o.data_vencimento is not null) and not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)');
    expect(cat.match(/calendario\.has_role\(auth\.uid\(\), 'admin'\)/g)).toHaveLength(2);
    // O primeiro ramo é a definição viva, linha por linha.
    expect(cat).toContain('select d.oferta_id, d.nome, d.produto_id, d.produto_nome, d.vendas, d.ultima_venda, o.group_id, d.vendas_pagas, d.origem, d.primeira_venda_paga, d.ultima_venda_paga, o.data_vencimento from das_vendas d left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id');
    expect(cat).toContain('order by t.ultima_venda desc nulls last, t.nome;');
    // E o cabeçalho conta o porquê, em vez de prometer que elas continuam valendo.
    expect(rollback).toContain('O CATÁLOGO DE VOLTA NÃO É EXATAMENTE O DE ANTES');
  });

  it('o ROLLBACK só apaga a linha da busca ou do link sem grupo, sem vencimento e sem venda de nenhum jeito', () => {
    const r = junto(tirarComentarios(rollback));
    const deletes = [...r.matchAll(/delete from [^;]*;/g)].map((m) => m[0]);
    expect(deletes).toHaveLength(1);
    const d = deletes[0];
    expect(d).toContain("where o.fonte in ('api', 'manual') and o.group_id is null and o.data_vencimento is null");
    expect(d).toContain('not exists (select 1 from calendario.guru_vendas v where v.oferta_id = o.oferta_id)');
    expect(d).toContain("(e.payload #>> '{product,offer,id}') = o.oferta_id");
    expect(d).toContain("when 'string' then i ->> 'offer' when 'object' then i -> 'offer' ->> 'id'");
    expect(d).toContain('not exists (select 1 from calendario.guru_direitos d where d.oferta_id = o.oferta_id)');
    expect(d).toContain("where p.situacao = 'aberta'");
    // Antes de tirar a coluna fonte.
    expect(rollback.indexOf('delete from calendario.guru_ofertas o')).toBeLessThan(rollback.indexOf('drop column if exists fonte'));
  });

  it('o agendador: horário, cabeçalho, prazo, nomes do Vault e nenhum segredo escrito', () => {
    const a = junto(agendador);
    expect(a).toContain("select cron.schedule( 'guru-ofertas', '9-59/10 * * * *',");
    expect(a).toContain("'x-ofertas-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_secret')");
    expect(a).toContain("url := (select decrypted_secret from vault.decrypted_secrets where name = 'guru_ofertas_url')");
    expect(a).toContain("body := jsonb_build_object('modo', 'sincronizar', 'origem', 'agendador')");
    expect(a).toContain('timeout_milliseconds := 150000');
    expect(a).toContain("encode(extensions.gen_random_bytes(32), 'hex'), 'guru_ofertas_secret',");
    expect(agendador).toContain("select cron.unschedule('guru-ofertas');");
    expect(agendador).toContain("delete from vault.secrets where name in ('guru_ofertas_url', 'guru_ofertas_secret');");
    expect(agendador).not.toMatch(/[0-9a-f]{64}/i);
    // O roteiro único da publicação: migração, Vault, função com verify_jwt
    // desligado, ensaio, primeira busca, agendador e site.
    const ordem = agendador.slice(0, agendador.indexOf('-- ── A.'));
    const passos = ['aplicar a migração', 'bloco B (o Vault)', 'verify_jwt: false', 'bloco D1, o ENSAIO',
      'bloco D2, a busca de verdade', 'bloco C (ligar o agendador)', 'publicar o site'];
    const posicoes = passos.map((p) => ordem.indexOf(p));
    expect(posicoes.every((i) => i > -1)).toBe(true);
    expect([...posicoes].sort((x, y) => x - y)).toEqual(posicoes);
    // O MCP não lê o config.toml: o roteiro manda conferir o verify_jwt.
    expect(ordem).toContain('list_edge_functions');
    // O ensaio sai pelo mesmo segredo e não grava.
    expect(agendador).toContain("--   body := jsonb_build_object('modo', 'sincronizar', 'ensaio', true, 'origem', 'agendador'),");
    // Os dois 401 separados: o da função e o do gateway.
    expect(agendador).toContain('401 com {"erro":"Não autorizado."}');
    expect(agendador).toContain('401 SEM o campo "erro"');
    // A resposta inteira, não os 300 primeiros caracteres.
    expect(agendador).toContain('left(content::text, 2000)');
    // O agendador não fica dentro de nenhuma migração.
    expect(tirarComentarios(sql)).not.toMatch(/cron\.schedule|vault\.create_secret/);
  });
});
