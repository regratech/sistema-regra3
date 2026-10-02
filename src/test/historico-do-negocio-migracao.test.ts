// A migração 20260929120000 (pedido do dono, 29/09/2026): o histórico do
// negócio, uma tabela que só cresce, alimentada pelos gatilhos e pelo registro
// da tela. Conferido no texto do SQL, sem banco (o ensaio no banco rodou à
// parte, dentro de um bloco desfeito).
//
// O que mais importa aqui é o que a tela NÃO consegue: editar, apagar, forjar
// autor, cargo, origem ou tipo automático. Se alguém abrir uma dessas portas
// mexendo na migração, o teste acusa antes do banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260929120000_historico_do_negocio.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O corpo inteiro de uma função, do "create" até o "$fn$;" que a fecha. */
function funcao(nome: string): string {
  const inicio = sql.search(new RegExp(`create (or replace )?function ${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const fim = sql.indexOf('$fn$;', inicio);
  if (fim < 0) throw new Error(`função ${nome} sem o $fn$; do fim`);
  return sql.slice(inicio, fim + 5);
}

/** O cabeçalho da função (até o primeiro $fn$): language, security, search_path. */
const cabecalho = (bloco: string) => bloco.slice(0, bloco.indexOf('$fn$'));

/** O SQL sem os comentários de linha, para as buscas não acharem texto de comentário. */
const semComentarios = sql.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** A lista entre parênteses logo depois de um trecho: "x in ('a', 'b')" dá ['a', 'b']. */
function listaDepois(texto: string, trecho: string): string[] {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`trecho não encontrado: ${trecho}`);
  const abre = texto.indexOf('(', i + trecho.length - 1);
  const fecha = texto.indexOf(')', abre);
  return [...texto.slice(abre, fecha).matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

const TRAVESSAO = String.fromCharCode(0x2014);

const TIPOS = ['etapa', 'campo', 'nota', 'contato', 'proposta', 'compromisso', 'interacao'];
const ORIGENS = ['equipe', 'automatico', 'ia', 'sistema'];
const CAMPOS = ['valor_estimado', 'data_desejada', 'pax_estimado', 'responsavel_usuario_id',
  'titulo', 'tipo_evento', 'local_evento', 'observacoes'];
const CANAIS_CONTATO = ['ligacao', 'whatsapp', 'email', 'reuniao', 'visita'];
const CANAIS_PROPOSTA = ['whatsapp', 'email', 'presencial', 'outro'];
const SUBTIPOS_COMPROMISSO = ['marcado', 'pedido', 'confirmado', 'remarcado', 'realizado', 'nao_compareceu', 'cancelado'];
// Os perfis de public.usuario (usuario_perfil_check) e o rótulo que a equipe vê.
const PERFIS: Array<[string, string]> = [
  ['dono', 'Dono'], ['gerente', 'Gerente'], ['comercial', 'Comercial'], ['cozinha', 'Cozinha'],
  ['logistica', 'Logística'], ['financeiro', 'Financeiro'], ['operacional', 'Operacional'],
];
const GATILHOS_DEFINER = [
  'public.lead_evento_da_etapa', 'public.lead_evento_dos_campos',
  'public.lead_evento_do_compromisso', 'public.lead_evento_da_interacao',
];

describe('a migração do histórico do negócio', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão e sem mexer em registrar_etapa_lead', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|do) /m));
    expect(semComentarios).not.toMatch(/function public\.registrar_etapa_lead/);
    expect(semComentarios).not.toMatch(/trigger trg_lead_etapa_(insert|update)/);
  });

  it('termina recarregando o schema do PostgREST (depois dele, só comentário)', () => {
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.lastIndexOf('insert into public.lead_evento'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  describe('a tabela', () => {
    it('tem os tipos, as origens e o texto de até 4000 caracteres do contrato', () => {
      expect(listaDepois(sql, "tipo             text not null check (tipo in (")).toEqual(TIPOS);
      expect(listaDepois(sql, "origem           text not null default 'equipe' check (origem in (")).toEqual(ORIGENS);
      expect(sql).toContain('texto            text check (char_length(texto) <= 4000)');
      expect(sql).toContain("dados            jsonb not null default '{}'::jsonb");
      expect(sql).toContain('autor_usuario_id uuid references public.usuario(id) on delete set null');
      expect(sql).toContain('transacao        bigint,');
    });

    it('o evento fica no buffet do negócio e vai embora com ele', () => {
      expect(sql).toContain('constraint lead_evento_negocio_fk foreign key (lead_id, empresa_id)\n'
        + '    references public.fato_lead (id, empresa_id) on delete cascade');
    });

    it('cada tipo aceita só o subtipo dele', () => {
      const trava = sql.slice(sql.indexOf('constraint lead_evento_subtipo_check'), sql.indexOf('constraint lead_evento_texto_obrigatorio'));
      expect(listaDepois(trava, "when 'campo'       then coalesce(subtipo in (")).toEqual(CAMPOS);
      expect(listaDepois(trava, "when 'contato'     then coalesce(subtipo in (")).toEqual(CANAIS_CONTATO);
      expect(listaDepois(trava, "when 'proposta'    then coalesce(subtipo in (")).toEqual(CANAIS_PROPOSTA);
      expect(listaDepois(trava, "when 'compromisso' then coalesce(subtipo in (")).toEqual(SUBTIPOS_COMPROMISSO);
      expect(trava).toContain("when 'etapa'       then subtipo is null");
      expect(trava).toContain("when 'nota'        then subtipo is null");
      expect(trava).toContain('else false');
      expect(sql).toContain("check (tipo not in ('nota', 'contato') or nullif(btrim(texto), '') is not null)");
    });

    it('os índices do contrato, com o único parcial de etapa e interação', () => {
      expect(sql).toContain('on public.lead_evento (lead_id, ocorrida_em desc)');
      expect(sql).toContain('on public.lead_evento (empresa_id)');
      expect(sql).toContain("create unique index if not exists uq_lead_evento_fonte on public.lead_evento (fonte, fonte_id)\n"
        + "  where fonte in ('fato_lead_etapa', 'crm_interacao');");
    });

    it('todo on conflict usa o predicado do índice único (sem ele o Postgres não acha o índice)', () => {
      const conflitos = [...semComentarios.matchAll(/on conflict \(([^)]*)\)([^;]*)/g)];
      expect(conflitos.length).toBe(4); // etapa e interação ao vivo, etapa e interação do passado
      for (const [, colunas, resto] of conflitos) {
        expect(colunas).toBe('fonte, fonte_id');
        expect(resto.trim()).toBe("where fonte in ('fato_lead_etapa', 'crm_interacao') do nothing");
      }
    });
  });

  describe('quem lê e quem escreve', () => {
    it('a tela só lê e registra: nada de update, delete ou truncate, nem para o service_role', () => {
      expect(sql).toContain('alter table public.lead_evento enable row level security;');
      expect(sql).toContain('revoke all on public.lead_evento from anon, authenticated;');
      expect(sql).toContain('grant select, insert on public.lead_evento to authenticated;');
      expect(sql).toContain('revoke update, delete, truncate on public.lead_evento from service_role;');
      const grants = [...semComentarios.matchAll(/grant ([^;]*) on public\.lead_evento to ([^;]*);/g)];
      expect(grants.map((g) => `${g[1]} -> ${g[2]}`)).toEqual(['select, insert -> authenticated']);
      expect(semComentarios).not.toMatch(/delete from public\.lead_evento/);
    });

    it('as políticas do contrato: ler no buffet (ou admin), registrar quem edita o CRM (ou admin)', () => {
      expect(sql).toContain('create policy crm_leitura on public.lead_evento for select to authenticated\n'
        + '  using (empresa_id = private.current_empresa_id() or private.e_admin());');
      expect(sql).toContain('create policy crm_registro on public.lead_evento for insert to authenticated\n'
        + '  with check ((empresa_id = private.current_empresa_id() and private.pode_editar_crm()) or private.e_admin());');
      const politicas = [...semComentarios.matchAll(/create policy (\w+) on public\.lead_evento for (\w+)/g)];
      expect(politicas.map((p) => p[2]).sort()).toEqual(['insert', 'select']);
    });
  });

  describe('o autor, o cargo e a origem', () => {
    it('o rótulo de cada perfil', () => {
      const bloco = funcao('private.rotulo_do_perfil');
      for (const [perfil, rotulo] of PERFIS) {
        expect(bloco).toMatch(new RegExp(`when '${perfil}'\\s+then '${rotulo}'`));
      }
    });

    it('o cargo vem da equipe, senão do perfil; de outro buffet é Suporte Regra 3', () => {
      const bloco = funcao('private.autor_por_usuario');
      expect(bloco).toContain('returns table (usuario_id uuid, nome text, cargo text)');
      expect(bloco).toContain("when u.empresa_id <> p_empresa then 'Suporte Regra 3'");
      expect(bloco).toContain('left join calendario.members m on m.id = u.member_id');
      expect(bloco).toContain('left join calendario.cargos c on c.id = m.cargo_id');
      expect(bloco).toContain("coalesce(nullif(btrim(c.nome), ''), private.rotulo_do_perfil(u.perfil))");
      expect(funcao('private.autor_agora')).toContain('where u.auth_user_id = auth.uid()');
    });

    it('as funções do autor são security definer com search_path vazio; só autor_agora chega na tela', () => {
      for (const nome of ['private.rotulo_do_perfil', 'private.autor_por_usuario', 'private.autor_agora', 'private.historico_origem']) {
        const topo = cabecalho(funcao(nome));
        expect(topo, nome).toContain('security definer');
        expect(topo, nome).toContain("set search_path = ''");
      }
      expect(sql).toContain('revoke execute on function private.rotulo_do_perfil(text) from public, anon, authenticated;');
      expect(sql).toContain('revoke execute on function private.autor_por_usuario(uuid, uuid) from public, anon, authenticated;');
      expect(sql).toContain('revoke execute on function private.historico_origem(integer) from public, anon, authenticated;');
      expect(sql).toContain('grant execute on function private.autor_agora(uuid) to authenticated;');
    });

    it('a origem: logado é equipe (ou automático mais fundo), o agente é ia, o resto é sistema', () => {
      const bloco = funcao('private.historico_origem');
      expect(bloco).toContain("case when pg_trigger_depth() > p_profundidade_normal then 'automatico' else 'equipe' end");
      expect(bloco).toContain("coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),\n"
        + "                  nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role') = 'service_role' then 'ia'");
      expect(bloco).toContain("else 'sistema'");
      // A etapa nasce um nível abaixo (dentro de registrar_etapa_lead); o resto, no primeiro.
      expect(funcao('public.lead_evento_da_etapa')).toContain('private.historico_origem(2)');
      for (const nome of ['public.lead_evento_dos_campos', 'public.lead_evento_do_compromisso', 'public.lead_evento_da_interacao']) {
        expect(funcao(nome), nome).toContain('private.historico_origem(1)');
      }
    });
  });

  describe('o registro pela tela', () => {
    const bloco = funcao('public.lead_evento_da_tela');

    it('roda como quem grava; só a tela passa pelas regras', () => {
      expect(cabecalho(bloco)).toContain('security invoker');
      expect(cabecalho(bloco)).toContain("set search_path = ''");
      expect(bloco).toContain("if current_user not in ('authenticated', 'anon') then\n    return new;");
      expect(sql).toContain('create trigger trg_lead_evento_da_tela\n  before insert on public.lead_evento');
    });

    it('só anotação, contato e proposta, com os canais do contrato', () => {
      expect(listaDepois(bloco, 'if new.tipo is null or new.tipo not in (')).toEqual(['nota', 'contato', 'proposta']);
      expect(listaDepois(bloco, "if new.tipo = 'contato' and coalesce(new.subtipo not in (")).toEqual(CANAIS_CONTATO);
      expect(listaDepois(bloco, "if new.tipo = 'proposta' and coalesce(new.subtipo not in (")).toEqual(CANAIS_PROPOSTA);
      expect(bloco).toContain("if new.tipo = 'nota' and new.subtipo is not null then");
    });

    it('texto obrigatório na anotação e no contato; valor da proposta número a partir de zero', () => {
      expect(bloco).toContain("new.texto := nullif(btrim(new.texto), '');");
      expect(bloco).toContain("if new.tipo in ('nota', 'contato') and new.texto is null then");
      expect(bloco).toContain('if char_length(new.texto) > 4000 then');
      expect(bloco).toContain("elsif jsonb_typeof(_valor) <> 'number' then");
      expect(bloco).toContain("elsif (_valor #>> '{}')::numeric < 0 then");
      expect(bloco).toContain("new.dados := jsonb_build_object('valor', _valor);");
    });

    it('o banco carimba o que a tela não forja', () => {
      expect(bloco).toContain('select l.empresa_id into _empresa from public.fato_lead l where l.id = new.lead_id;');
      expect(bloco).toContain('new.empresa_id := _empresa;');
      expect(bloco).toContain("new.origem := 'equipe';");
      expect(bloco).toContain('into new.autor_usuario_id, new.autor_nome, new.autor_cargo\n    from private.autor_agora(_empresa) a;');
      expect(bloco).toContain('new.transacao := txid_current();');
      expect(bloco).toContain('new.fonte := null;');
      expect(bloco).toContain('new.fonte_id := null;');
      expect(bloco).toContain('new.criado_em := now();');
    });

    it('a data vai de 90 dias atrás até 5 minutos à frente; sem data é agora', () => {
      expect(bloco).toContain('new.ocorrida_em := coalesce(new.ocorrida_em, now());');
      expect(bloco).toContain("if new.ocorrida_em < now() - interval '90 days' or new.ocorrida_em > now() + interval '5 minutes' then");
    });
  });

  describe('os gatilhos', () => {
    it('gravam como postgres com search_path vazio e não viram RPC', () => {
      for (const nome of GATILHOS_DEFINER) {
        const topo = cabecalho(funcao(nome));
        expect(topo, nome).toContain('returns trigger');
        expect(topo, nome).toContain('security definer');
        expect(topo, nome).toContain("set search_path = ''");
        expect(sql, nome).toContain(`revoke execute on function ${nome}() from public, anon, authenticated;`);
      }
    });

    it('cada tabela de origem ganha o seu gatilho', () => {
      expect(sql).toContain('create trigger trg_lead_etapa_historico\n  after insert on public.fato_lead_etapa');
      expect(sql).toContain('create trigger trg_lead_historico\n  after update on public.fato_lead');
      expect(sql).toContain('create trigger trg_crm_compromisso_z_historico\n  after insert or update on public.crm_compromisso\n'
        + '  for each row when (new.lead_id is not null)');
      expect(sql).toContain('create trigger trg_crm_interacao_historico\n  after insert or delete on public.crm_interacao');
    });

    it('o do compromisso roda depois dos que já existem; o da interação, antes do follow up', () => {
      // O Postgres dispara os gatilhos da mesma tabela em ordem alfabética.
      for (const existente of ['trg_crm_compromisso_degustacao', 'trg_crm_compromisso_move_negocio', 'trg_crm_compromisso_remarcacao']) {
        expect('trg_crm_compromisso_z_historico' > existente, existente).toBe(true);
      }
      expect('trg_crm_interacao_historico' < 'trg_crm_interacao_vira_compromisso').toBe(true);
    });

    it('os dados do negócio: um evento por campo do contrato, texto vazio igual a nulo', () => {
      const bloco = funcao('public.lead_evento_dos_campos');
      const subtipos = [...bloco.matchAll(/'subtipo', '(\w+)'/g)].map((m) => m[1]);
      expect(subtipos).toEqual(CAMPOS);
      for (const texto of ['titulo', 'local_evento', 'observacoes']) {
        expect(bloco).toContain(`if nullif(btrim(old.${texto}), '') is distinct from nullif(btrim(new.${texto}), '') then`);
      }
      expect(bloco).toContain("if (old.tipo_evento_id, nullif(btrim(old.tipo_evento_outro), ''))\n"
        + "     is distinct from (new.tipo_evento_id, nullif(btrim(new.tipo_evento_outro), '')) then");
      expect(bloco).toContain("to_char(new.data_desejada, 'YYYY-MM-DD')");
      // O nome do responsável só sai quando ele é do buffet do negócio (nos dois lados da troca).
      expect(bloco.match(/where u\.id = (old|new)\.responsavel_usuario_id and u\.empresa_id = new\.empresa_id\)/g)).toHaveLength(2);
      expect(bloco).not.toMatch(/where u\.id = (old|new)\.responsavel_usuario_id\)/);
      // Fora de propósito: a ordem e o carimbo mudam a cada arrasto; a etapa vem pela etapa.
      expect(bloco).not.toMatch(/(old|new)\.(ordem|atualizado_em|etapa_funil)\b/);
      expect(bloco).toContain('if jsonb_array_length(_m) = 0 then\n    return null;');
    });

    it('a agenda: pedido ou marcado ao nascer, a mudança de status e o remarcado com o início de antes', () => {
      const bloco = funcao('public.lead_evento_do_compromisso');
      expect(bloco).toContain("if tg_op = 'INSERT' or old.lead_id is distinct from new.lead_id then");
      expect(bloco).toContain("_subtipos := array[case when new.status = 'solicitado' then 'pedido' else 'marcado' end];");
      expect(listaDepois(bloco, 'and new.status in (')).toEqual(['confirmado', 'realizado', 'nao_compareceu', 'cancelado']);
      expect(bloco).toContain("if new.inicio is distinct from old.inicio and new.status <> 'cancelado' then");
      expect(bloco).toContain("_dados := _dados || jsonb_build_object('de_inicio', old.inicio);");
      expect(bloco).toContain("case when _s = 'realizado' then left(nullif(btrim(new.resultado), ''), 4000) end");
    });

    it('a interação apagada não sai do histórico: fica marcada', () => {
      const bloco = funcao('public.lead_evento_da_interacao');
      expect(bloco).toContain("set dados = dados || jsonb_build_object('apagada_em', now(), 'apagada_por_nome', _autor_nome)");
      expect(bloco).toContain("where fonte = 'crm_interacao' and fonte_id = old.id;");
      expect(bloco).toContain('new.ocorrida_em,');
    });

    // A revisão de 29/09/2026 provou no banco as duas portas abaixo: pela
    // política crm_escrita a tela grava em fato_lead_etapa e em crm_interacao
    // com qualquer usuario_id.
    it('etapa gravada à mão em fato_lead_etapa por quem está logado não vira evento', () => {
      const bloco = funcao('public.lead_evento_da_etapa');
      const guarda = bloco.indexOf('if auth.uid() is not null and pg_trigger_depth() < 2 then\n    return null;\n  end if;');
      expect(guarda).toBeGreaterThan(-1);
      // A guarda vem antes de qualquer gravação.
      expect(guarda).toBeLessThan(bloco.indexOf('insert into public.lead_evento'));
    });

    it('a interação é assinada por quem está logado; o usuario_id da linha só vale sem login (o agente)', () => {
      const bloco = funcao('public.lead_evento_da_interacao');
      expect(bloco).toContain('  if auth.uid() is not null then\n'
        + '    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo\n'
        + '      from private.autor_agora(new.empresa_id) a;\n'
        + '  elsif new.usuario_id is not null then\n'
        + '    select a.usuario_id, a.nome, a.cargo into _autor_id, _autor_nome, _autor_cargo\n'
        + '      from private.autor_por_usuario(new.usuario_id, new.empresa_id) a;\n'
        + '  end if;');
    });
  });

  describe('o passado', () => {
    const passado = sql.slice(sql.indexOf('-- 5. O PASSADO'), sql.indexOf("notify pgrst, 'reload schema';"));

    it('as etapas inteiras, as interações e a agenda com negócio, sem transação', () => {
      expect(passado).toContain('from public.fato_lead_etapa e');
      expect(passado).toContain('from public.crm_interacao i\n  join public.fato_lead l on l.id = i.lead_id');
      expect(passado).toContain('from public.crm_compromisso c\n  join public.fato_lead l on l.id = c.lead_id');
      expect([...passado.matchAll(/insert into public\.lead_evento/g)].length).toBe(3);
      // transacao nula em todos: é o que separa o passado do que o gatilho grava.
      expect([...passado.matchAll(/a\.usuario_id, a\.nome, a\.cargo, null, '(fato_lead_etapa|crm_interacao|crm_compromisso)'/g)]
        .map((m) => m[1])).toEqual(['fato_lead_etapa', 'crm_interacao', 'crm_compromisso']);
      expect(passado).toContain("case when e.usuario_id is null then 'sistema' else 'equipe' end");
    });

    it('roda de novo sem duplicar', () => {
      expect([...passado.matchAll(/on conflict \(fonte, fonte_id\)/g)].length).toBe(2);
      expect(passado).toContain("where x.fonte = 'crm_compromisso' and x.fonte_id = c.id");
    });

    it('a agenda pelos carimbos: confirmar no mesmo instante de nascer é marcar, não confirmar', () => {
      expect(passado).toContain("('confirmado', case when c.confirmado_em > c.criado_em then c.confirmado_em end, c.confirmado_por, null)");
      expect(passado).toContain("case when c.status in ('realizado', 'nao_compareceu') then c.baixa_em end, c.baixa_por");
      expect(passado).toContain("('cancelado', c.cancelado_em, null, null)");
    });
  });
});
