// A migração 20260929150000 (pedido do dono, 29/09/2026): nenhuma cópia de
// cadastro fica velha. Conferido no texto do SQL, sem banco (o ensaio no banco
// rodou à parte, dentro de um bloco desfeito, com todos os casos do contrato).
//
// O que mais importa aqui é o que não pode voltar a acontecer: renomear alguém
// e as ações, o Meus dados, o CRM, o histórico ou o nome do buffet ficarem com
// o nome velho; o login do membro trocar o perfil dele; quem saiu da equipe
// continuar no CRM; renomear o cliente apagar o que alguém digitou. E que as
// funções que já existiam foram trocadas mexendo só no que o contrato pede.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260929150000_cadastro_sempre_em_dia.sql');
const historico = ler('supabase/migrations/20260929120000_historico_do_negocio.sql');
const meusDados = ler('supabase/migrations/20260929140000_nome_de_meus_dados_no_crm.sql');
const equipe = ler('supabase/migrations/20260928190000_equipe_das_pessoas_sem_login.sql');
const financeiro = ler('supabase/migrations/20260825120000_financeiro.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O corpo inteiro de uma função, do "create" até o fim que a fecha ($fn$; ou $$;). */
function funcaoEm(texto: string, nome: string, fim = '$fn$;'): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function ${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const final = texto.indexOf(fim, inicio);
  if (final < 0) throw new Error(`função ${nome} sem o ${fim} do fim`);
  return texto.slice(inicio, final + fim.length);
}
const funcao = (nome: string) => funcaoEm(sql, nome);

/** O cabeçalho da função (até o primeiro $fn$): language, security, search_path. */
const cabecalho = (bloco: string) => bloco.slice(0, bloco.indexOf('$fn$'));

/** O SQL sem os comentários de linha, para as buscas não acharem texto de comentário. */
const semComentarios = sql.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

const TRAVESSAO = String.fromCharCode(0x2014);

// As funções que esta migração cria (todas gatilho ou apoio de gatilho).
const NOVAS = [
  'private.membro_login_so_pelo_servico', 'private.membro_nome_aparado',
  'private.nome_do_membro_nas_acoes', 'private.membro_no_meus_dados', 'private.email_do_login_nas_copias',
  'private.usuario_tem_registro', 'private.membro_removido_no_crm', 'private.nome_do_cliente_nas_copias',
  'private.operacao_cliente_do_negocio', 'private.receita_cliente_da_operacao',
  'private.cliente_do_negocio_nas_operacoes', 'private.cliente_da_operacao_no_financeiro',
];
const ARGUMENTOS: Record<string, string> = { 'private.usuario_tem_registro': 'uuid' };

// Gatilho, tabela e o momento (o nome decide a ordem entre os da mesma tabela).
const GATILHOS: Array<[string, string, string]> = [
  ['trg_membro_login_so_pelo_servico', 'calendario.members', 'before insert or update of member_user_id'],
  ['trg_membro_nome_aparado', 'calendario.members', 'before insert or update of name'],
  ['trg_profiles_nome_no_crm', 'calendario.profiles', 'after insert or update of name'],
  ['trg_membro_nome_nas_acoes', 'calendario.members', 'after update of name'],
  ['trg_membro_no_meus_dados', 'calendario.members', 'after update of name'],
  ['trg_membro_removido_no_crm', 'calendario.members', 'before delete'],
  ['trg_usuario_nome_no_historico', 'public.usuario', 'after update of nome'],
  ['trg_cliente_nome_nas_copias', 'public.dim_cliente', 'after update of nome'],
  ['operacoes_cliente_do_negocio', 'calendario.operacoes', 'before insert or update of lead_id, cliente_id'],
  ['trg_fin_receita_cliente_da_operacao', 'public.fin_receita', 'before insert or update of operacao_id, cliente_id'],
  ['trg_lead_cliente_nas_operacoes', 'public.fato_lead', 'after update of cliente_id'],
  ['operacoes_cliente_no_financeiro', 'calendario.operacoes', 'after update of cliente_id'],
];

describe('a migração do cadastro sempre em dia', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão e sem mexer em registrar_etapa_lead nem em lead_exige_coleta', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|delete|comment|do) /m));
    expect(semComentarios).not.toMatch(/function public\.(registrar_etapa_lead|lead_exige_coleta)/);
    expect(semComentarios).not.toMatch(/trigger trg_lead_(etapa_insert|etapa_update|exige_coleta)/);
  });

  it('termina recarregando o schema do PostgREST (depois dele, só comentário)', () => {
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.lastIndexOf('raise exception'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  describe('as funções', () => {
    it('as novas são security definer, search_path vazio e sem execute para a tela', () => {
      for (const nome of NOVAS) {
        const topo = cabecalho(funcao(nome));
        expect(topo, nome).toContain('security definer');
        expect(topo, nome).toContain("set search_path = ''");
        expect(sql, nome).toContain(`revoke execute on function ${nome}(${ARGUMENTOS[nome] ?? ''}) from public, anon, authenticated;`);
      }
      expect(semComentarios).not.toMatch(/grant execute/);
    });

    it('tudo é create or replace; cada gatilho é apagado antes de ser criado (menos o de auth.users)', () => {
      expect(semComentarios).not.toMatch(/create function /);
      expect(sql).toContain('add column if not exists ativo boolean not null default true;');
      for (const [gatilho, tabela, quando] of GATILHOS) {
        const drop = sql.indexOf(`drop trigger if exists ${gatilho} on ${tabela};`);
        const cria = sql.indexOf(`create trigger ${gatilho}\n  ${quando} on ${tabela}\n`);
        expect(drop, gatilho).toBeGreaterThan(-1);
        expect(cria, gatilho).toBeGreaterThan(drop);
      }
      const criados = [...semComentarios.matchAll(/create trigger (\w+)/g)].map((m) => m[1]);
      expect(criados.sort()).toEqual([...GATILHOS.map((g) => g[0]), 'on_auth_user_email_calendario'].sort());
    });
  });

  describe('pessoas', () => {
    it('só a chave de serviço (ou o admin) liga um login à equipe; pela API só dá para soltar', () => {
      // Sem isso, qualquer pessoa logada ligava na própria equipe o login do dono
      // de outro buffet e trocava o Meus dados, o nome do buffet e as ações dele.
      const bloco = funcao('private.membro_login_so_pelo_servico');
      expect(bloco).toContain("if auth.uid() is null or calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then\n    return new;");
      expect(bloco).toContain("if new.member_user_id is not null\n"
        + "     and (tg_op = 'INSERT' or new.member_user_id is distinct from old.member_user_id) then");
      expect(bloco).toContain("using errcode = 'insufficient_privilege';");
      expect(sql).toContain('before insert or update of member_user_id on calendario.members');
    });

    it('o nome da equipe é gravado sem espaço nas pontas', () => {
      expect(funcao('private.membro_nome_aparado')).toContain('new.name := btrim(new.name);\n  return new;');
    });

    it('Meus dados recusa, só na troca, o nome de outra pessoa da mesma equipe, antes de gravar qualquer cópia', () => {
      const bloco = funcao('private.nome_do_perfil_no_crm');
      const recusa = bloco.indexOf("  if tg_op = 'UPDATE'\n     and exists (select 1 from calendario.members m\n"
        + '                  where m.member_user_id = new.user_id\n                    and m.name is distinct from _nome');
      expect(recusa).toBeGreaterThan(-1);
      expect(recusa).toBeLessThan(bloco.indexOf('  update public.usuario u'));
      for (const trecho of ['and o.id <> m.id\n                                    and btrim(o.name) = _nome',
        'where d.user_id = m.owner_id\n                                       and btrim(d.name) = _nome',
        'where a.user_id = m.owner_id\n                                       and btrim(a.responsible) = _nome']) {
        expect(bloco.slice(recusa), trecho).toContain(trecho);
      }
      expect(bloco).toContain("raise exception 'Já existe outra pessoa com o nome % nesta equipe. Escolha um nome diferente.', _nome\n"
        + "      using errcode = 'unique_violation';");
    });

    it('P1 e P7: Meus dados mantém o que já fazia e passa a trocar o buffet e as ações do próprio calendário', () => {
      const antes = funcaoEm(meusDados, 'private.nome_do_perfil_no_crm');
      const agora = funcao('private.nome_do_perfil_no_crm');
      // As duas cópias de 20260929140000 continuam letra por letra.
      const usuario = antes.slice(antes.indexOf('  update public.usuario u'), antes.indexOf('  return null;\nend;'));
      expect(usuario).toContain('update calendario.members m');
      expect(agora).toContain(usuario);
      expect(agora).toContain("  if tg_op = 'UPDATE' and nullif(btrim(old.name), '') is not distinct from _nome then\n    return null;");
      expect(agora).toContain('  update public.empresa e\n     set nome = _nome\n   where e.dono_user_id = new.user_id\n'
        + '     and e.nome is distinct from _nome;');
      expect(agora).toContain('    update calendario.actions a\n       set responsible = _nome\n     where a.user_id = new.user_id\n'
        + '       and btrim(a.responsible) = _antigo;');
      // Homônimo na equipe da própria pessoa, com o nome antigo ou o novo: não troca.
      expect(agora).toContain('where m.owner_id = new.user_id\n                        and nullif(btrim(m.name), \'\') in (_antigo, _nome)) then');
    });

    it('P1: renomear na equipe troca as ações do calendário do dono com o nome que meu_nome() devolve', () => {
      const bloco = funcao('private.nome_do_membro_nas_acoes');
      expect(bloco).toContain('if _antigo is null or _novo is null or _antigo = _novo then');
      expect(bloco).toContain('  update calendario.actions a\n     set responsible = new.name\n   where a.user_id = new.owner_id\n'
        + '     and btrim(a.responsible) = _antigo;');
      // Homônimo: outro membro do mesmo dono ou o próprio dono com o nome antigo
      // ou com o novo (trocar juntaria as ações das duas pessoas).
      expect(bloco).toContain("and m.id <> new.id\n                and nullif(btrim(m.name), '') in (_antigo, _novo))");
      expect(bloco).toContain("where p.user_id = new.owner_id\n                   and nullif(btrim(p.name), '') in (_antigo, _novo)) then");
      expect(bloco.indexOf('return null;\n  end if;\n\n  update calendario.actions')).toBeGreaterThan(bloco.indexOf('or exists'));
    });

    it('P2: o login do membro não regrava o perfil; o resto de provisionar_empresa é o de 20260825120000', () => {
      const antes = funcaoEm(financeiro, 'public.provisionar_empresa', '\n$$;');
      const agora = funcao('public.provisionar_empresa');
      const miolo = (f: string) => f.slice(f.indexOf('declare'), f.indexOf('  insert into public.usuario (empresa_id, auth_user_id, nome, perfil)'))
        .split('\n').filter((l) => !l.startsWith('  -- excluded.perfil') && !l.startsWith('  -- ninguém.')).join('\n');
      expect(miolo(agora)).toBe(miolo(antes));
      expect(agora).not.toContain('perfil     = excluded.perfil\n');
      expect(agora).toContain('when public.usuario.empresa_id is distinct from excluded.empresa_id\n'
        + "                                 or (public.usuario.member_id is null and excluded.perfil = 'dono')\n"
        + '                               then excluded.perfil\n'
        + '                               else public.usuario.perfil');
      expect(agora).toContain("     or (public.usuario.member_id is null and excluded.perfil = 'dono'\n"
        + '         and public.usuario.perfil is distinct from excluded.perfil);');
      expect(cabecalho(agora)).toContain("set search_path to 'public'");
    });

    it('P3: da equipe para o Meus dados só o nome, só de quem tem login e só quando muda', () => {
      const bloco = funcao('private.membro_no_meus_dados');
      expect(bloco).toContain('if new.member_user_id is null or _nome is null or old.name is not distinct from new.name then\n    return null;');
      expect(bloco.match(/where p\.user_id = new\.member_user_id/g)).toHaveLength(1);
      expect(bloco).toContain('and p.name is distinct from _nome;');
      // O e-mail de Meus dados é o do login (P4): copiar o da equipe deixava os
      // dois diferentes quando alguém gravava members.email direto.
      expect(bloco).not.toMatch(/email/);
    });

    it('P4: o e-mail do login chega em Meus dados e na equipe sem nunca derrubar o login', () => {
      const bloco = funcao('private.email_do_login_nas_copias');
      expect(bloco).toContain('where p.user_id = new.id');
      expect(bloco).toContain('where m.member_user_id = new.id');
      expect(bloco.split('exception when unique_violation or check_violation then\n    raise warning')).toHaveLength(3);
      // auth.users é do supabase_auth_admin: nada de drop; cria só se não existe.
      expect(semComentarios).not.toMatch(/drop trigger[^;]*auth\.users/);
      expect(sql).toContain("where tgrelid = 'auth.users'::regclass\n                    and tgname = 'on_auth_user_email_calendario') then\n"
        + '    create trigger on_auth_user_email_calendario\n      after update of email on auth.users\n'
        + '      for each row execute function private.email_do_login_nas_copias();');
    });

    it('P5: tudo o que aponta para a ficha, lido de pg_constraint, mais as listas e o histórico', () => {
      const bloco = funcao('private.usuario_tem_registro');
      expect(bloco).toContain("and c.confrelid = 'public.usuario'::regclass");
      expect(bloco).toContain("execute format('select exists (select 1 from %s where %I = $1)', _fk.tabela, _fk.coluna)");
      // @> usa o índice GIN; "= any" lia a tabela inteira.
      expect(bloco).toContain('c.participantes_usuario_ids @> array[p_usuario]');
      expect(bloco).toContain('d.participantes_usuario_ids @> array[p_usuario]');
      expect(bloco).not.toMatch(/= any \(/);
      for (const chave of ["e.dados -> 'de' ->> 'id'", "e.dados -> 'para' ->> 'id'", "e.dados ->> 'apagada_por_usuario_id'"]) {
        expect(bloco).toContain(`${chave} = p_usuario::text`);
      }
      // O "de" e o "para" com o tipo e o subtipo do índice parcial.
      expect(bloco.match(/where e\.tipo = 'campo' and e\.subtipo = 'responsavel_usuario_id'\n/g)).toHaveLength(2);
    });

    it('os ids de pessoas dentro do histórico têm índice, com o mesmo texto que os gatilhos procuram', () => {
      expect(sql).toContain("create index if not exists idx_lead_evento_responsavel_de\n  on public.lead_evento ((dados -> 'de' ->> 'id'))\n"
        + "  where tipo = 'campo' and subtipo = 'responsavel_usuario_id';");
      expect(sql).toContain("create index if not exists idx_lead_evento_responsavel_para\n  on public.lead_evento ((dados -> 'para' ->> 'id'))\n"
        + "  where tipo = 'campo' and subtipo = 'responsavel_usuario_id';");
      expect(sql).toContain("create index if not exists idx_lead_evento_apagada_por\n  on public.lead_evento ((dados ->> 'apagada_por_usuario_id'))\n"
        + "  where (dados ->> 'apagada_por_usuario_id') is not null;");
      // Os índices vêm antes das funções que os usam.
      expect(sql.indexOf('idx_lead_evento_apagada_por')).toBeLessThan(sql.indexOf('create or replace function private.usuario_tem_registro'));
      const historico = funcao('private.nome_do_usuario_no_historico');
      expect(historico).toContain("where e.tipo = 'campo'\n     and e.subtipo = 'responsavel_usuario_id'");
      expect(historico).toContain("and e.dados ->> 'apagada_por_usuario_id' = _id");
    });

    it('P5: quem sai da equipe tem a ficha apagada ou inativa, sem membro e sem login, antes da chave soltar o vínculo', () => {
      const bloco = funcao('private.membro_removido_no_crm');
      expect(bloco).toContain("where u.perfil <> 'dono'");
      expect(bloco).toContain('u.member_id = old.id');
      expect(bloco).toContain('    if private.usuario_tem_registro(_ficha) then\n      update public.usuario u\n'
        + '         set ativo = false,\n             member_id = null,\n             auth_user_id = null\n'
        + '       where u.id = _ficha;\n    else\n      delete from public.usuario u where u.id = _ficha;');
      expect(bloco).toContain('return old;');
      expect(sql).toContain('before delete on calendario.members');
    });

    it('P5: o espelho da equipe é o de 20260928190000 com uma linha a mais, a ficha inativa não é adotada pelo nome', () => {
      const antes = funcaoEm(equipe, 'calendario.espelhar_membro_no_crm');
      const agora = funcao('calendario.espelhar_membro_no_crm');
      expect(agora.replace("          and x.ativo\n", '')).toBe(antes);
      expect(agora.indexOf('and x.ativo')).toBeGreaterThan(agora.indexOf('2. Adoção pelo nome'));
      expect(agora.indexOf('and x.ativo')).toBeLessThan(agora.indexOf('3. Atualiza a ficha'));
    });

    it('P6: o "de", o "para" e quem apagou acompanham o nome; o autor continua como era', () => {
      const bloco = funcao('private.nome_do_usuario_no_historico');
      expect(bloco).toContain('  update public.lead_evento e\n     set autor_nome = _nome\n   where e.autor_usuario_id = new.id\n'
        + '     and e.autor_nome is distinct from _nome;');
      expect(bloco).toContain("where e.tipo = 'campo'\n     and e.subtipo = 'responsavel_usuario_id'\n     and e.empresa_id = new.empresa_id");
      expect(bloco).toContain("jsonb_build_object('de', (e.dados -> 'de') || jsonb_build_object('nome', _nome))");
      expect(bloco).toContain("jsonb_build_object('para', (e.dados -> 'para') || jsonb_build_object('nome', _nome))");
      expect(bloco).toContain("and e.dados ->> 'apagada_por_usuario_id' = _id");
      expect(bloco).not.toMatch(/autor_cargo/);
    });

    it('P6: a interação apagada guarda o id de quem apagou; o resto da função é o de 20260929120000 letra por letra', () => {
      const antes = funcaoEm(historico, 'public.lead_evento_da_interacao');
      const agora = funcao('public.lead_evento_da_interacao');
      const deVolta = agora
        .replace('select a.usuario_id, a.nome into _autor_id, _autor_nome from private.autor_agora(old.empresa_id) a;',
          'select a.nome into _autor_nome from private.autor_agora(old.empresa_id) a;')
        .replace(", 'apagada_por_usuario_id', _autor_id)", ')');
      expect(deVolta).toBe(antes);
      expect(agora).not.toBe(antes);
    });
  });

  describe('clientes', () => {
    const bloco = funcao('private.nome_do_cliente_nas_copias');

    it('C1: só troca a cópia exata (o nome inteiro ou "nome · resto"), só nos registros deste cliente', () => {
      expect(bloco).toContain("_prefixo := _antigo || ' · ';");
      expect(bloco).toContain('where l.cliente_id = new.id\n     and (btrim(l.titulo) = _antigo or left(l.titulo, char_length(_prefixo)) = _prefixo);');
      expect(bloco).toContain('where (o.cliente_id = new.id\n          or o.lead_id in (select l.id from public.fato_lead l where l.cliente_id = new.id))');
      expect(bloco).toContain('and (btrim(r.descricao) = _antigo or left(r.descricao, char_length(_prefixo)) = _prefixo);');
      // Nada de LIKE: um "%" ou "_" no nome do cliente não pode virar curinga.
      expect(bloco).not.toMatch(/\blike\b/i);
      for (const campo of ['o.name', 'o.titulo_negocio', 'l.titulo', 'r.descricao']) {
        expect(bloco, campo).toContain(`_novo || substr(${campo}, char_length(_antigo) + 1)`);
      }
    });

    it('C1: a degustação individual é refeita só se ainda tem o nome montado com o nome antigo', () => {
      expect(bloco).toContain('set name = private.crm_degustacao_nome(d.id)');
      expect(bloco).toContain("and o.name = 'Degustação individual · ' || old.nome || ' · ' || private.crm_quando_falado(d.inicio)");
      expect(bloco).toContain("and d.tipo = 'degustacao_individual'");
    });

    it('C2: o cliente vem do negócio e da operação, antes das conferências de buffet', () => {
      expect(funcao('private.operacao_cliente_do_negocio')).toContain(
        'select l.cliente_id into _cliente from public.fato_lead l where l.id = new.lead_id;');
      expect(funcao('private.receita_cliente_da_operacao')).toContain(
        'select o.cliente_id into _cliente from calendario.operacoes o where o.id = new.operacao_id;');
      // Operação sem cliente não apaga o cliente do faturamento.
      expect(funcao('private.receita_cliente_da_operacao')).toContain('if _cliente is not null then\n    new.cliente_id := _cliente;');
      // O Postgres dispara os gatilhos BEFORE da mesma tabela em ordem alfabética.
      expect('operacoes_cliente_do_negocio' < 'operacoes_confere_empresa').toBe(true);
      expect('trg_fin_receita_cliente_da_operacao' < 'trg_fin_receita_vinculos').toBe(true);
      expect(funcao('private.cliente_do_negocio_nas_operacoes')).toContain('where o.lead_id = new.id');
      expect(funcao('private.cliente_da_operacao_no_financeiro')).toContain('where r.operacao_id = new.id');
    });
  });

  describe('o que já tinha ficado para trás', () => {
    const acerto = sql.slice(sql.indexOf('-- ── 10.'), sql.indexOf("notify pgrst, 'reload schema';"));

    it('o nome do buffet volta a ser o do dono', () => {
      expect(acerto).toContain('update public.empresa e\n   set nome = btrim(p.name)\n  from calendario.profiles p\n'
        + ' where p.user_id = e.dono_user_id');
    });

    it('a ficha de quem já saiu só é apagada sem registro; com registro fica inativa', () => {
      expect(acerto).toContain("where u.member_id is null\n       and u.auth_user_id is null\n       and u.perfil <> 'dono'\n       and u.ativo");
      expect(acerto).toContain('    if private.usuario_tem_registro(_ficha) then\n      update public.usuario u set ativo = false where u.id = _ficha;\n'
        + '    else\n      delete from public.usuario u where u.id = _ficha;');
      // Nenhum delete fora desse laço e do gatilho de quem sai da equipe.
      expect([...semComentarios.matchAll(/delete from /g)]).toHaveLength(2);
    });

    it('termina conferindo: se algo não fechou, nada fica', () => {
      for (const msg of ['Ficou buffet com o nome diferente do nome do dono', 'Ficou ficha ativa sem membro e sem login no CRM',
        'Ficou operação com cliente diferente do negócio', 'Ficou Meus dados com e-mail diferente do login']) {
        expect(acerto, msg).toContain(`raise exception '${msg}';`);
      }
    });
  });
});
