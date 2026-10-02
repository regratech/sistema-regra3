// A degustação com vagas e a operação dela: o que a migração 20260928120000
// promete, conferido no texto do SQL (sem banco).
//
// São as regras que nenhuma tela consegue garantir sozinha: a nona pessoa numa
// coletiva de oito, dois vendedores gravando o último lugar no mesmo segundo,
// a operação da degustação caindo nas regras do evento vendido. Se alguém
// mexer na migração e tirar uma dessas travas, o teste acusa antes do banco.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');

const CAMINHO = 'supabase/migrations/20260928120000_degustacao_com_operacao.sql';
const CAMINHO_ROLLBACK = 'supabase/migrations/ROLLBACK-20260928120000_degustacao_com_operacao.sql';
const sql = ler(CAMINHO);
const agendaDe2709 = ler('supabase/migrations/20260927140000_agenda_comercial.sql');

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

/** As colunas do `returns table (...)` de uma função. */
function colunasDoRetorno(bloco: string): string[] {
  const m = bloco.match(/returns table \(([\s\S]*?)\)\s*\n\s*language/);
  if (!m) throw new Error('returns table não encontrado');
  return m[1].split(',').map((c) => c.trim().split(/\s+/)[0]).filter(Boolean);
}

/** A leitura do celular desta migração. */
const feedNovo = () => funcao(sql, 'public.crm_agenda_feed_ler');

/** A posição de um trecho, falhando alto se ele não estiver lá. */
function onde(texto: string, trecho: string): number {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`trecho não encontrado: ${trecho}`);
  return i;
}

describe('a migração da degustação com operação', () => {
  it('segue o padrão do projeto: lock_timeout antes da primeira DDL, sem travessão', () => {
    for (const [nome, texto] of [['migração', sql], ['rollback', ler(CAMINHO_ROLLBACK)]] as const) {
      expect(texto, nome).not.toContain('—');
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava, nome).toBeGreaterThan(-1);
      expect(trava, nome).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|update|delete|comment|do) /m));
      expect((texto.split('$fn$').length - 1) % 2, nome).toBe(0);
    }
  });

  it('toda função security definer fixa o search_path', () => {
    const blocos = sql.split(/^create (?:or replace )?function /m).slice(1);
    expect(blocos.length).toBe(16);
    const definer = blocos.filter((b) => cabecalho(b).includes('security definer'));
    expect(definer.length).toBeGreaterThan(0);
    for (const b of definer) expect(cabecalho(b), b.slice(0, 60)).toMatch(/set search_path to '[^']*'/);
  });
});

describe('a tabela crm_degustacao', () => {
  it('nasce com RLS e as quatro políticas do CRM', () => {
    expect(sql).toContain('create table if not exists public.crm_degustacao (');
    expect(sql).toContain('alter table public.crm_degustacao enable row level security;');
    for (const p of ['crm_leitura', 'crm_escrita', 'crm_admin_leitura', 'crm_admin_escrita']) {
      expect(sql, p).toContain(`drop policy if exists ${p} on public.crm_degustacao;`);
      expect(sql, p).toContain(`create policy ${p} on public.crm_degustacao`);
    }
    // Escrever pede o papel de edição do CRM, na leitura e na gravação.
    expect(sql).toContain(
      'create policy crm_escrita on public.crm_degustacao for all to authenticated\n'
      + '  using (empresa_id = private.current_empresa_id() and private.pode_editar_crm())\n'
      + '  with check (empresa_id = private.current_empresa_id() and private.pode_editar_crm());',
    );
  });

  it('anon fora e sem delete: degustação se cancela, e o histórico dos clientes fica', () => {
    expect(sql).toContain('revoke all on public.crm_degustacao from anon;');
    expect(sql).not.toMatch(/grant [^;]*delete[^;]* on public\.crm_degustacao\b/);
  });

  it('a tela grava só as colunas dela: operacao_id, sequencia e carimbos são do banco', () => {
    const revoke = onde(sql, 'revoke all on public.crm_degustacao from authenticated;');
    expect(revoke).toBeLessThan(onde(sql, 'grant select on public.crm_degustacao to authenticated;'));
    const insert = sql.match(/grant insert \(([^)]*)\)\s+on public\.crm_degustacao to authenticated;/)?.[1];
    const update = sql.match(/grant update \(([^)]*)\)\s+on public\.crm_degustacao to authenticated;/)?.[1];
    const colunas = (t?: string) => (t ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    expect(colunas(insert)).toEqual(['empresa_id', 'tipo', 'inicio', 'fim', 'meio', 'local', 'responsavel_usuario_id',
      'participantes_usuario_ids', 'vagas', 'status', 'observacoes']);
    expect(colunas(update)).toEqual(['inicio', 'fim', 'meio', 'local', 'responsavel_usuario_id',
      'participantes_usuario_ids', 'vagas', 'status', 'observacoes']);
    // Com operacao_id livre, o vendedor ligava a degustação a qualquer operação e cancelar a apagava.
    for (const c of ['operacao_id', 'sequencia', 'cancelado_em', 'criado_por', 'id']) {
      expect(colunas(insert), c).not.toContain(c);
      expect(colunas(update), c).not.toContain(c);
    }
    expect(sql).not.toContain('grant select, insert, update on public.crm_degustacao to authenticated;');
  });

  it('o que a tela grava cabe nos grants: DegustacaoGravavel e o patch de mudarDegustacao', () => {
    const agenda = ler('src/lib/agenda.ts');
    const gravavel = agenda.match(/export type DegustacaoGravavel = Pick<Degustacao, 'empresa_id'> & Partial<Pick<Degustacao,([\s\S]*?)>>;/)?.[1] ?? '';
    const insert = sql.match(/grant insert \(([^)]*)\)/)?.[1] ?? '';
    for (const c of [...gravavel.matchAll(/'(\w+)'/g)].map((m) => m[1])) expect(insert, c).toContain(c);
    const store = ler('src/lib/crm-store.ts');
    const patch = store.match(/patch: Partial<Pick<Degustacao, ([\s\S]*?)>>,/)?.[1] ?? '';
    const update = sql.match(/grant update \(([^)]*)\)/)?.[1] ?? '';
    const campos = [...patch.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(campos.length).toBeGreaterThan(0);
    for (const c of campos) expect(update, c).toContain(c);
  });

  it('as regras da linha: horário, uma vaga na individual e o status', () => {
    expect(sql).toContain('constraint crm_degustacao_horario_check check (fim > inicio)');
    expect(sql).toContain("constraint crm_degustacao_individual_uma_vaga check (tipo <> 'degustacao_individual' or vagas = 1)");
    expect(sql).toContain('vagas         integer not null default 1 check (vagas between 1 and 200)');
    expect(sql).toContain("status        text not null default 'ativa' check (status in ('ativa', 'cancelada'))");
    // Cancelada não volta, e o tipo e o buffet não mudam depois de criada.
    const prepara = funcao(sql, 'public.crm_degustacao_prepara');
    expect(prepara).toContain("raise exception 'Degustação cancelada não volta: crie outra'");
    expect(prepara).toContain('new.empresa_id := old.empresa_id;');
    expect(prepara).toContain('new.tipo := old.tipo;');
    expect(prepara).toContain("raise exception 'A degustação já tem mais clientes do que % vagas'");
  });

  it('a view das vagas lê como a pessoa e conta inscritos, confirmados e pedidos', () => {
    const view = sql.slice(onde(sql, 'create or replace view public.crm_degustacao_com_vagas'), onde(sql, 'from public.crm_degustacao d;'));
    expect(view).toContain('with (security_invoker = true)');
    // Ocupa vaga quem está dentro e quem já teve baixa (veio ou faltou): a mesma conta do banco e do celular.
    expect(view).toMatch(/c\.status in \('solicitado', 'confirmado', 'realizado', 'nao_compareceu'\)\)::integer as inscritos/);
    expect(view).toMatch(/c\.status = 'confirmado'\)::integer as confirmados/);
    expect(view).toMatch(/c\.status = 'solicitado'\)::integer as pedidos/);
    expect(sql).toContain('revoke all on public.crm_degustacao_com_vagas from anon;');
  });
});

describe('o compromisso do cliente na degustação', () => {
  it('pacote_evento_id vira degustacao_id, com a chave para a degustação', () => {
    const bloco = sql.slice(onde(sql, 'do $$'), onde(sql, 'end $$;'));
    expect(bloco).toContain("column_name = 'pacote_evento_id'");
    expect(bloco).toContain('alter table public.crm_compromisso rename column pacote_evento_id to degustacao_id;');
    // Depois do rename ninguém usa o nome velho.
    expect(sql).not.toMatch(/\b(new|old|c|m)\.pacote_evento_id\b/);
    const fk = onde(sql, 'add constraint crm_compromisso_degustacao_fkey');
    expect(fk).toBeGreaterThan(onde(sql, 'rename column pacote_evento_id to degustacao_id'));
    expect(sql).toContain('foreign key (degustacao_id) references public.crm_degustacao(id) on delete restrict;');
  });

  it('as coletivas antigas do mesmo horário viram uma degustação só, sem esbarrar nos próprios clientes', () => {
    const desliga = onde(sql, 'alter table public.crm_degustacao disable trigger trg_crm_degustacao_2_conflito;');
    const desligaC = onde(sql, 'alter table public.crm_compromisso disable trigger trg_crm_compromisso_2_conflito;');
    const laco = onde(sql, "where tipo in ('degustacao_individual', 'degustacao_coletiva') and degustacao_id is null");
    const liga = onde(sql, 'alter table public.crm_degustacao enable trigger trg_crm_degustacao_2_conflito;');
    const ligaC = onde(sql, 'alter table public.crm_compromisso enable trigger trg_crm_compromisso_2_conflito;');
    const check = onde(sql, '-- Degustação sempre com a sua degustação; o resto, nunca.');
    // O choque de horário fica desligado só durante a conversão, e volta antes do check.
    for (const d of [desliga, desligaC]) expect(d).toBeLessThan(laco);
    for (const l of [liga, ligaC]) {
      expect(l).toBeGreaterThan(laco);
      expect(l).toBeLessThan(check);
    }
    // Os triggers existem antes de serem desligados.
    expect(onde(sql, 'create trigger trg_crm_degustacao_2_conflito')).toBeLessThan(desliga);
    expect(onde(sql, 'create trigger trg_crm_compromisso_2_conflito')).toBeLessThan(desligaC);
    const bloco = sql.slice(laco, liga);
    // Mesmo buffet, horário, meio, local e responsável: a mesma degustação.
    expect(bloco).toContain('where d.id = any (_criadas)');
    expect(bloco).toContain("and coalesce(d.local, '') = coalesce(_c.local, '')");
    expect(bloco).toContain('and d.responsavel_usuario_id is not distinct from _c.responsavel_usuario_id');
    // Pelo menos 8 vagas, ou quantos já estavam dentro.
    expect(bloco).toContain('select greatest(count(*), 8)::integer into _vagas');
    expect(bloco).toContain('least(_vagas, 200)');
    // Sem ninguém que não cancelou, a degustação é cancelada (e a operação sai).
    expect(bloco).toMatch(/set status = 'cancelada'\s+where d\.id = any \(_criadas\)\s+and not exists \(/);
  });

  it('degustação sempre com a sua degustação, e o check só entra depois de ligar as que já existem', () => {
    const check = onde(sql, '-- Degustação sempre com a sua degustação; o resto, nunca.');
    expect(sql).toContain(
      'alter table public.crm_compromisso add constraint crm_compromisso_degustacao_check check (\n'
      + "  (tipo in ('degustacao_individual', 'degustacao_coletiva')) = (degustacao_id is not null));",
    );
    // O laço que dá uma degustação a cada compromisso antigo vem antes: senão o check falharia nas linhas de hoje.
    const laco = onde(sql, "where tipo in ('degustacao_individual', 'degustacao_coletiva') and degustacao_id is null");
    expect(laco).toBeLessThan(check);
    // Virou follow up ou visita: sai da degustação (e libera a vaga).
    expect(funcao(sql, 'public.crm_compromisso_prepara')).toContain('new.degustacao_id := null;');
  });

  it('na coletiva quem manda no horário, no meio, no local e no responsável é a degustação', () => {
    const prepara = funcao(sql, 'public.crm_compromisso_prepara');
    for (const campo of ['inicio', 'fim', 'meio', 'local', 'responsavel_usuario_id', 'participantes_usuario_ids']) {
      expect(prepara, campo).toContain(`new.${campo} := _d.${campo};`);
    }
    expect(prepara).toContain("raise exception 'Escolha a degustação coletiva deste cliente, ou crie uma nova'");
    // A individual nasce aqui, com uma vaga.
    expect(prepara).toMatch(/insert into public\.crm_degustacao[\s\S]*'degustacao_individual'[\s\S]*returning id into new\.degustacao_id;/);
  });

  it('a trava das vagas: a linha da degustação travada antes de conferir, e a mensagem de lotada', () => {
    const prepara = funcao(sql, 'public.crm_compromisso_prepara');
    const trava = onde(prepara, 'select * into _d from public.crm_degustacao where id = new.degustacao_id for no key update;');
    const cancelada = onde(prepara, "raise exception 'Essa degustação foi cancelada'");
    const conta = onde(prepara, 'select count(*) into _dentro');
    const lotada = onde(prepara, 'if _dentro >= _d.vagas then');
    // A linha travada e relida antes de conferir: quem reduz as vagas ou cancela
    // segura a mesma linha, então entrar espera e confere a versão gravada.
    expect(trava).toBeLessThan(cancelada);
    expect(cancelada).toBeLessThan(conta);
    expect(conta).toBeLessThan(lotada);
    // A cópia do horário da coletiva vem da mesma leitura travada.
    expect(trava).toBeLessThan(onde(prepara, 'new.inicio := _d.inicio;'));
    expect(prepara).not.toContain("pg_advisory_xact_lock(hashtextextended('crm_degustacao:'");
    expect(prepara).toContain("and c.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu');");
    // Reduzir as vagas conta do mesmo jeito.
    expect(funcao(sql, 'public.crm_degustacao_prepara'))
      .toContain("c.status in ('solicitado', 'confirmado', 'realizado', 'nao_compareceu')) then");
    expect(prepara).toContain("raise exception 'A degustação de % está lotada: % de % vagas',\n"
      + '          private.crm_quando_falado(_d.inicio), _dentro, _d.vagas');
    // "03/10 14h" ou "03/10 14h30", em Brasília.
    const quando = funcao(sql, 'private.crm_quando_falado');
    expect(quando).toContain("'America/Sao_Paulo', 'DD/MM'");
    expect(quando).toContain("'FMHH24') || 'h'");
  });

  it('o conflito de horário não conta os clientes da mesma degustação', () => {
    const conflito = funcao(sql, 'public.crm_compromisso_conflito');
    expect(conflito).toContain('and (new.degustacao_id is null or c.degustacao_id is distinct from new.degustacao_id)');
    // A coletiva ocupa o horário mesmo sem cliente, menos a do próprio compromisso.
    expect(conflito).toContain('and d.id is distinct from new.degustacao_id');
    expect(conflito).toContain("and d.tipo = 'degustacao_coletiva'");
    expect(sql).toContain(
      'before insert or update of inicio, fim, meio, status, responsavel_usuario_id, degustacao_id on public.crm_compromisso',
    );
    // Do lado da degustação, o mesmo cuidado com os clientes dela.
    const daDegustacao = funcao(sql, 'public.crm_degustacao_conflito');
    expect(daDegustacao).toContain('and c.degustacao_id is distinct from new.id');
    expect(daDegustacao).toContain('and d.id <> new.id');
    expect(sql).toContain(
      'before insert or update of inicio, fim, meio, status, responsavel_usuario_id on public.crm_degustacao',
    );
    // A mesma trava nos dois: compromisso e coletiva do mesmo responsável esperam um pelo outro.
    const chave = "pg_advisory_xact_lock(hashtextextended('crm_compromisso:' || new.responsavel_usuario_id::text, 0))";
    expect(conflito).toContain(chave);
    expect(daDegustacao).toContain(chave);
    for (const b of [conflito, daDegustacao]) expect(b).toContain("using errcode = 'exclusion_violation'");
  });
});

describe('a operação da degustação', () => {
  it('os dois tipos novos, ligados ao pacote de Relacionamento', () => {
    expect(sql).toContain("('degustacao_individual', 'Degustação individual', 90, true, '#8A6420', 'relacionamento', 'Degustação individual')");
    expect(sql).toContain("('degustacao_coletiva',   'Degustação coletiva',   91, true, '#8C5638', 'relacionamento', 'Degustação coletiva')");
    expect(funcao(sql, 'calendario.operacao_tipo_da_agenda')).toContain('só o nome e a cor podem mudar');
  });

  it('abre por função security definer, uma só, sem lead_id nem cliente_id', () => {
    const abre = funcao(sql, 'private.crm_degustacao_abre_operacao');
    expect(cabecalho(abre)).toContain('security definer');
    expect(cabecalho(abre)).toContain("set search_path to ''");
    // A linha travada: duas confirmações ao mesmo tempo não abrem duas operações.
    expect(abre).toContain('from public.crm_degustacao where id = _degustacao for update;');
    expect(abre).toContain('if _d.operacao_id is not null then\n    return _d.operacao_id;');
    const colunas = abre.match(/insert into calendario\.operacoes \(([^)]*)\)/)?.[1].split(',').map((c) => c.trim());
    expect(colunas).toEqual(['user_id', 'name', 'event_date', 'tipo_key', 'local_evento', 'responsavel_usuario_id']);
    // Com negócio ou cliente ela cairia nas regras do evento vendido (Do funil, faturamento).
    expect(colunas).not.toContain('lead_id');
    expect(colunas).not.toContain('cliente_id');
    expect(sql).toContain('create unique index if not exists uq_crm_degustacao_operacao on public.crm_degustacao (operacao_id)');
  });

  it('copia o checklist do pacote do tipo, com Função e Quando em campos_extras', () => {
    const abre = funcao(sql, 'private.crm_degustacao_abre_operacao');
    expect(abre).toContain('from calendario.action_templates t');
    expect(abre).toContain('where t.event_category = ot.pacote_categoria');
    expect(abre).toContain('and t.event_subcategory = ot.pacote_subcategoria');
    expect(abre).toContain("coalesce(t.campos_extras, '{}'::jsonb)");
    // A coluna do pacote vale também no checklist da operação.
    expect(sql).toContain("set escopo = 'ambos'");
  });

  it('a coletiva abre ao nascer, a individual ao confirmar, e cancelar apaga a operação', () => {
    const depois = funcao(sql, 'public.crm_degustacao_depois');
    expect(depois).toMatch(/if tg_op = 'INSERT' then\s+if new\.tipo = 'degustacao_coletiva' then\s+perform private\.crm_degustacao_abre_operacao\(new\.id\);/);
    expect(depois).toContain('delete from calendario.operacoes where id = new.operacao_id;');
    expect(depois).toContain("set status = 'cancelado'\n     where degustacao_id = new.id and status in ('solicitado', 'confirmado');");
    // Remarcar leva os clientes e a data da operação (e o prazo de cada ação).
    expect(depois).toContain('set inicio = new.inicio, fim = new.fim, meio = new.meio, local = new.local,');
    expect(depois).toContain('set event_date = _data,');
    expect(depois).toContain('set delivery_date = _data - days_to_delivery');
    const doCompromisso = funcao(sql, 'public.crm_compromisso_degustacao');
    // A individual abre ao entrar em confirmado (o detalhe fica no teste de baixo).
    expect(doCompromisso).toMatch(/if new\.status = 'confirmado'\s+and \(tg_op = 'INSERT'[^)]*\) then\s+perform private\.crm_degustacao_abre_operacao\(_nova\);/);
    // Cancelar a última degustação confirmada devolve o negócio para Qualificado.
    const move = funcao(sql, 'public.crm_compromisso_move_negocio');
    expect(move).toContain("set etapa_funil = 'qualificado'\n     where id = new.lead_id and etapa_funil = 'visita';");
  });

  it('a operação acompanha a degustação: o nome com a data nova, nas duas, e o responsável', () => {
    const nome = funcao(sql, 'private.crm_degustacao_nome');
    expect(cabecalho(nome)).toContain('security definer');
    expect(cabecalho(nome)).toContain("set search_path to ''");
    expect(nome).toContain("return 'Degustação coletiva · ' || private.crm_quando_falado(_d.inicio);");
    expect(nome).toContain("return 'Degustação individual · ' || coalesce(_quem || ' · ', '') || private.crm_quando_falado(_d.inicio);");
    expect(funcao(sql, 'private.crm_degustacao_abre_operacao')).toContain('_nome := private.crm_degustacao_nome(_d.id);');
    const depois = funcao(sql, 'public.crm_degustacao_depois');
    // A individual remarcada também troca a data no nome (antes ficava a velha).
    expect(depois).toContain('name = coalesce(private.crm_degustacao_nome(new.id), name)');
    expect(depois).not.toContain("case when tipo_key = 'degustacao_coletiva'");
    expect(depois).toContain(
      'if new.operacao_id is not null and new.responsavel_usuario_id is distinct from old.responsavel_usuario_id then\n'
      + '    update calendario.operacoes set responsavel_usuario_id = new.responsavel_usuario_id',
    );
  });

  it('o contador do celular não espera a linha da degustação (sem deadlock com remarcar)', () => {
    const doCompromisso = funcao(sql, 'public.crm_compromisso_degustacao');
    const pulos = doCompromisso.match(/for no key update skip locked/g) ?? [];
    expect(pulos.length).toBe(2);
    expect(doCompromisso).not.toMatch(/update public\.crm_degustacao set sequencia = sequencia \+ 1 where id = _nova;/);
  });

  it('a individual abre a operação ao entrar em confirmado, não em toda edição', () => {
    const doCompromisso = funcao(sql, 'public.crm_compromisso_degustacao');
    expect(doCompromisso).toMatch(/if new\.status = 'confirmado'\s+and \(tg_op = 'INSERT' or old\.status is distinct from 'confirmado' or _velha is distinct from _nova\) then\s+perform private\.crm_degustacao_abre_operacao\(_nova\);/);
  });

  it('travar uma ação do pacote chega às operações de degustação abertas', () => {
    const trava = funcao(sql, 'calendario.propagate_trava_acao');
    expect(cabecalho(trava)).toContain('security definer');
    expect(trava).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then");
    expect(trava).toContain('update calendario.actions a');
    expect(trava).toContain('update calendario.operacao_acoes oa');
    expect(trava).toContain('join calendario.operacao_tipos ot on ot.key = o.tipo_key');
    expect(trava).toContain('and ot.pacote_subcategoria = _event_subcategory');
    expect(trava).toContain('and oa.bloco = _category_key');
    expect(trava).toContain('return _n + _m;');
    // O rollback devolve a de antes, só com os eventos do Calendário.
    const antes = funcao(ler(CAMINHO_ROLLBACK), 'calendario.propagate_trava_acao');
    expect(antes).toContain('update calendario.actions a');
    expect(antes).not.toContain('operacao_acoes');
  });

  it('renomear o pacote nas Ações padrão passa pela cascata; trocar o pacote na mão, não', () => {
    const guarda = funcao(sql, 'calendario.operacao_tipo_da_agenda');
    expect(guarda).toContain('or new.pacote_subcategoria is null');
    expect(guarda).toContain('and (exists (select 1 from calendario.event_subcategories s\n'
      + '                         where s.category_key = old.pacote_categoria and s.name = old.pacote_subcategoria)');
    expect(guarda).toContain('or not exists (select 1 from calendario.event_subcategories s\n'
      + '                                where s.category_key = new.pacote_categoria and s.name = new.pacote_subcategoria)');
  });

  it('a coluna do pacote da degustação continua nos dois módulos, mesmo gravada como campanha', () => {
    const f = funcao(sql, 'calendario.acao_coluna_do_pacote_da_operacao');
    expect(f).toContain("if new.pacote_categoria is not null and new.escopo = 'campanha' and exists (");
    expect(f).toContain("new.escopo := 'ambos';");
    expect(sql).toContain('before insert or update of escopo, pacote_categoria, pacote_subcategoria on calendario.acao_colunas');
    const rb = ler(CAMINHO_ROLLBACK);
    // No rollback o gatilho sai antes de devolver as colunas para 'campanha'.
    expect(onde(rb, 'drop trigger if exists trg_acao_coluna_do_pacote_da_operacao on calendario.acao_colunas;'))
      .toBeLessThan(onde(rb, "   set escopo = 'campanha'"));
    expect(rb).toContain('drop function if exists calendario.acao_coluna_do_pacote_da_operacao();');
  });

  it('a tela reabre a operação só com permissão, e anon nunca', () => {
    const abrir = funcao(sql, 'public.crm_degustacao_abrir_operacao');
    expect(cabecalho(abrir)).toContain('security definer');
    expect(abrir).toContain('private.e_admin() or (_empresa = private.current_empresa_id() and private.pode_editar_crm())');
    expect(sql).toContain('revoke execute on function public.crm_degustacao_abrir_operacao(uuid) from public, anon;');
    expect(sql).toContain('grant execute on function public.crm_degustacao_abrir_operacao(uuid) to authenticated;');
    expect(sql).toContain('revoke execute on function private.crm_degustacao_abre_operacao(uuid) from public, anon, authenticated;');
  });
});

describe('as funções de gatilho não viram RPC', () => {
  const novas = [
    'calendario.operacao_tipo_da_agenda()',
    'private.crm_quando_falado(timestamptz)',
    'private.crm_degustacao_nome(uuid)',
    'calendario.acao_coluna_do_pacote_da_operacao()',
    'public.crm_degustacao_prepara()',
    'public.crm_degustacao_conflito()',
    'public.crm_degustacao_depois()',
    'public.crm_compromisso_degustacao()',
  ];

  it('as novas têm revoke de public, anon e authenticated', () => {
    for (const f of novas) expect(sql, f).toContain(`revoke execute on function ${f} from public, anon, authenticated;`);
  });

  it('toda função de gatilho desta migração tem o revoke aqui ou na de 27/09', () => {
    const gatilhos = [...sql.matchAll(/create or replace function (\w+\.\w+)\(\)\s*\nreturns trigger/g)].map((m) => m[1]);
    expect(gatilhos.length).toBe(9);
    for (const g of gatilhos) {
      const revoke = `revoke execute on function ${g}() from public, anon, authenticated;`;
      if (sql.includes(revoke)) continue;
      // As de 27/09 são refeitas com create or replace, que guarda os grants de antes.
      expect(agendaDe2709, g).toContain(revoke);
      expect(sql, g).not.toContain(`drop function if exists ${g}(`);
    }
  });
});

describe('os eventos da operação na agenda, sem as degustações', () => {
  it('crm_eventos_operacao deixa de fora o tipo com pacote', () => {
    const f = funcao(sql, 'public.crm_eventos_operacao');
    // left join: a operação sem tipo continua aparecendo.
    expect(f).toContain('left join calendario.operacao_tipos ot on ot.key = o.tipo_key');
    expect(f).toContain('and ot.pacote_subcategoria is null');
    expect(sql).toContain('revoke execute on function public.crm_eventos_operacao(date, date, uuid) from public, anon;');
    expect(sql).toContain('grant execute on function public.crm_eventos_operacao(date, date, uuid) to authenticated;');
  });

  it('o retorno é o mesmo da de 27/09 (create or replace não troca o tipo de retorno)', () => {
    expect(colunasDoRetorno(funcao(sql, 'public.crm_eventos_operacao')))
      .toEqual(colunasDoRetorno(funcao(agendaDe2709, 'public.crm_eventos_operacao')));
  });
});

describe('o feed do celular', () => {
  const feed = feedNovo();

  it('ganha degustacao_id e clientes, com drop antes do create', () => {
    const colunas = colunasDoRetorno(feed);
    expect(colunas.slice(-2)).toEqual(['degustacao_id', 'clientes']);
    expect(feed).toMatch(/degustacao_id uuid,\s*\n\s*clientes integer\s*\n\)/);
    expect(onde(sql, 'drop function if exists public.crm_agenda_feed_ler(text);'))
      .toBeLessThan(onde(sql, 'create function public.crm_agenda_feed_ler(_token_hash text)'));
  });

  it('as colunas são os campos de LinhaDoFeed do ics.ts', () => {
    const ics = ler('supabase/functions/_shared/ics.ts');
    const corpo = ics.match(/export interface LinhaDoFeed \{([\s\S]*?)\n\}/)?.[1] ?? '';
    const campos = [...corpo.matchAll(/^\s+(\w+)\??:/gm)].map((m) => m[1]);
    expect(campos).toEqual(colunasDoRetorno(feed));
  });

  it('a coletiva sai numa linha só, e os clientes dela saem da lista de compromissos', () => {
    expect(feed).toContain("and c.tipo <> 'degustacao_coletiva'");
    expect(feed).toContain('from public.crm_degustacao d');
    expect(feed).toContain("and d.tipo = 'degustacao_coletiva'");
    expect(feed).toContain("case when d.status = 'cancelada' then 'cancelado' else 'confirmado' end");
    // Os nomes só no completo; telefone nunca.
    expect(feed).toMatch(/case when _l\.detalhe = 'completo' then \(\s*select string_agg\(coalesce\(cl\.nome, fl\.titulo\), ', '/);
    const coletiva = feed.slice(onde(feed, '-- A coletiva, uma linha só'));
    expect(coletiva).toContain('null::text,\n             d.id,');
    expect(coletiva).not.toContain('telefone');
  });

  it('continua só com a chave de serviço', () => {
    expect(sql).toContain('revoke execute on function public.crm_agenda_feed_ler(text) from public, anon, authenticated;');
    expect(sql).toContain('grant execute on function public.crm_agenda_feed_ler(text) to service_role;');
    expect(sql).not.toMatch(/grant execute on function public\.crm_agenda_feed_ler\(text\) to [^\n]*authenticated/);
    expect(feed).toContain('limit 500');
  });
});

describe('o rollback', () => {
  it('o arquivo existe', () => {
    expect(existsSync(join(process.cwd(), CAMINHO_ROLLBACK))).toBe(true);
  });

  const rb = existsSync(join(process.cwd(), CAMINHO_ROLLBACK)) ? ler(CAMINHO_ROLLBACK) : '';

  it('desfaz o rename, depois de soltar o check e a chave', () => {
    const bloco = rb.slice(rb.lastIndexOf('do $$'), rb.lastIndexOf('end $$;'));
    expect(bloco).toContain("column_name = 'degustacao_id'");
    expect(bloco).toContain('alter table public.crm_compromisso rename column degustacao_id to pacote_evento_id;');
    const rename = onde(rb, 'rename column degustacao_id to pacote_evento_id');
    expect(onde(rb, 'drop constraint if exists crm_compromisso_degustacao_check')).toBeLessThan(rename);
    expect(onde(rb, 'drop constraint if exists crm_compromisso_degustacao_fkey')).toBeLessThan(rename);
    // A coluna volta vazia, como era.
    expect(onde(rb, 'update public.crm_compromisso set degustacao_id = null')).toBeLessThan(rename);
  });

  it('tira a tabela, a view, as funções e os tipos, e devolve o feed e os eventos de antes', () => {
    expect(onde(rb, 'drop view if exists public.crm_degustacao_com_vagas;'))
      .toBeLessThan(onde(rb, 'drop table if exists public.crm_degustacao;'));
    for (const f of [
      'public.crm_degustacao_prepara()', 'public.crm_degustacao_conflito()', 'public.crm_degustacao_depois()',
      'public.crm_degustacao_abrir_operacao(uuid)', 'private.crm_degustacao_abre_operacao(uuid)',
      'private.crm_quando_falado(timestamptz)', 'public.crm_compromisso_degustacao()',
      'private.crm_degustacao_nome(uuid)',
    ]) {
      expect(rb, f).toContain(`drop function if exists ${f};`);
    }
    expect(rb).toContain("delete from calendario.operacao_tipos where key in ('degustacao_individual', 'degustacao_coletiva');");
    const feedDeAntes = colunasDoRetorno(funcao(rb, 'public.crm_agenda_feed_ler'));
    expect(feedDeAntes).not.toContain('degustacao_id');
    expect(feedDeAntes).not.toContain('clientes');
    expect(feedDeAntes).toEqual(colunasDoRetorno(feedNovo()).slice(0, -2));
    expect(funcao(rb, 'public.crm_eventos_operacao')).not.toContain('pacote_subcategoria');
  });
});
