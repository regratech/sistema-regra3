// A migração 20260930200000 (decisão do dono, 30/09/2026): a central de
// conversas do zero, marco 1, o espelho do WhatsApp do buffet. Conferido no
// texto do SQL, sem banco.
//
// O que mais importa aqui é o isolamento: um buffet nunca vê o outro, a tela só
// lê, o admin da Regra 3 não tem caminho especial e o Realtime inteiro não cai
// por falta de execute nas funções da política. Se alguém abrir uma dessas
// portas mexendo na migração, o teste acusa antes do banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260930200000_central_conversas_espelho.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20260930200000_central_conversas_espelho.sql');
const agendador = ler('supabase/agendador/whatsapp.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O texto sem os comentários de linha, para as buscas não acharem texto de comentário. */
const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
const semComentarios = tirarComentarios(sql);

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

/** O create table inteiro, até o ");" que fecha. */
function tabela(nome: string): string {
  const inicio = sql.indexOf(`create table if not exists public.${nome} (`);
  if (inicio < 0) throw new Error(`tabela ${nome} não encontrada`);
  return sql.slice(inicio, sql.indexOf('\n);', inicio) + 3);
}

/** A lista entre parênteses logo depois de um trecho: "x in ('a', 'b')" dá ['a', 'b']. */
function listaDepois(texto: string, trecho: string): string[] {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`trecho não encontrado: ${trecho}`);
  const abre = texto.indexOf('(', i + trecho.length - 1);
  const fecha = texto.indexOf(')', abre);
  return [...texto.slice(abre, fecha).matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

const TRAVESSAO = String.fromCharCode(0x2014);

const TABELAS = [
  'whatsapp_numero', 'whatsapp_numero_segredo', 'whatsapp_conversa', 'whatsapp_mensagem',
  'whatsapp_envio', 'whatsapp_leitura', 'whatsapp_entrada', 'whatsapp_registro',
];
// Só o servidor: RLS ligada, sem política e sem grant para a tela.
const SO_SERVIDOR = ['whatsapp_numero_segredo', 'whatsapp_envio', 'whatsapp_entrada'];
const NA_PUBLICACAO = ['whatsapp_numero', 'whatsapp_conversa', 'whatsapp_mensagem'];
const ANTIGAS = ['whatsapp_mensagem', 'whatsapp_conversa', 'whatsapp_vinculo', 'whatsapp_instancia', 'fato_atendimento_ia'];
const NIVEIS = ['nao_ve', 've', 'responde', 'administra'];
const RPCS: Array<[string, string]> = [
  ['public.whatsapp_meu_acesso', ''],
  ['public.whatsapp_marcar_lida', 'uuid, timestamptz'],
  ['public.whatsapp_definir_nivel', 'uuid, text'],
  ['public.whatsapp_ignorar_conversa', 'uuid, boolean'],
  ['public.whatsapp_niveis_da_equipe', ''],
];
const GATILHOS = [
  'private.whatsapp_numero_fixo', 'private.whatsapp_carimbo_pelo_numero',
  'private.whatsapp_carimbo_pela_conversa', 'private.whatsapp_mensagem_na_conversa',
  'private.whatsapp_mensagem_mudou_na_conversa', 'private.nivel_conversas_so_pela_central',
];

describe('a migração da central de conversas', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão, recarrega o PostgREST no fim', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|do) /m));
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.lastIndexOf('$trava$;'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  it('nenhuma ocorrência de e_admin: o admin da Regra 3 não tem caminho especial', () => {
    expect(sql).not.toContain('e_admin');
    expect(semComentarios).not.toMatch(/has_role/);
  });

  it('confere antes o que pressupõe (autopromoção fechada, usuario.ativo, a unique do negócio)', () => {
    const pre = sql.slice(sql.indexOf('do $pre$'), sql.indexOf('$pre$;'));
    expect(pre).toContain("to_regprocedure('private.e_gestor_crm()') is null");
    expect(pre).toContain("has_table_privilege('authenticated', 'public.usuario', 'UPDATE')");
    expect(pre).toContain("column_name = 'ativo'");
    expect(pre).toContain("conname = 'fato_lead_id_empresa'");
    expect(pre).toContain("raise exception 'Aplique antes: %'");
  });

  describe('o desenho antigo sai', () => {
    const bloco = sql.slice(sql.indexOf('do $antigo$'), sql.indexOf('$antigo$;'));

    it('as cinco tabelas, sem cascade', () => {
      for (const t of ANTIGAS) expect(bloco, t).toContain(`drop table public.${t};`);
      expect(semComentarios).not.toMatch(/drop table[^;]*cascade/i);
    });

    it('as que voltam com o mesmo nome só caem se ainda forem as antigas', () => {
      expect(bloco).toContain("table_name = 'whatsapp_conversa' and column_name = 'instancia_id'");
      expect(bloco).toContain("table_name = 'whatsapp_mensagem' and column_name = 'papel'");
      expect(bloco).toContain('if _conversa_antiga then\n    drop table public.whatsapp_conversa;');
      expect(bloco).toContain('if _mensagem_antiga then\n    drop table public.whatsapp_mensagem;');
    });

    it('antes do drop: função ou job que cite as antigas, ou linha guardada, param a migração', () => {
      const drop = bloco.indexOf('drop table');
      for (const trecho of ['from pg_proc p', 'from cron.job', 'select count(*) into _n from public.whatsapp_conversa;']) {
        const i = bloco.indexOf(trecho);
        expect(i, trecho).toBeGreaterThan(-1);
        expect(i, trecho).toBeLessThan(drop);
      }
    });
  });

  describe('o nível de conversas', () => {
    it('a regra do membro: o gravado, senão o papel; valor desconhecido é nao_ve', () => {
      const bloco = funcao('private.nivel_conversas_do_membro');
      expect(listaDepois(bloco, "when p_permissoes ->> 'conversas' in (")).toEqual(NIVEIS);
      expect(bloco).toContain("then case when p_permissoes ->> 'role' = 'admin_equipe' then 'administra' else 'nao_ve' end");
      expect(bloco).toContain("else 'nao_ve'");
    });

    it('quem está logado: sem a funcionalidade nao_ve, dono administra, o resto pelo membro', () => {
      const bloco = funcao('private.nivel_conversas');
      expect(cabecalho(bloco)).toContain('security definer');
      expect(cabecalho(bloco)).toContain("set search_path to 'public'");
      expect(bloco).toContain("when not calendario.tem_funcionalidade('conversas') then 'nao_ve'");
      expect(bloco).toContain("when u.perfil = 'dono' then 'administra'");
      expect(bloco).toContain('else private.nivel_conversas_do_membro(m.permissions)');
      expect(bloco).toContain('where u.auth_user_id = auth.uid()\n        and u.ativo');
      expect(bloco).toContain("'nao_ve');");
    });

    it('o buffet das conversas só vem com nível', () => {
      const bloco = funcao('private.empresa_conversas');
      expect(cabecalho(bloco)).toContain('security definer');
      expect(bloco).toContain("and private.nivel_conversas() <> 'nao_ve';");
    });

    it('execute das duas para authenticated (sem ele o Realtime inteiro cai) e não para anon', () => {
      for (const f of ['private.nivel_conversas()', 'private.empresa_conversas()']) {
        expect(sql).toContain(`grant execute on function ${f} to authenticated;`);
        expect(sql).toContain(`revoke execute on function ${f} from public, anon;`);
        expect(semComentarios).not.toContain(`revoke execute on function ${f} from public, anon, authenticated`);
      }
      const trava = sql.slice(sql.indexOf('do $trava$'), sql.indexOf('$trava$;'));
      expect(trava).toContain("has_schema_privilege('authenticated', 'private', 'usage')");
      expect(trava).toContain("has_function_privilege('authenticated', 'private.nivel_conversas()', 'execute')");
      expect(trava).toContain("has_function_privilege('authenticated', 'private.empresa_conversas()', 'execute')");
    });
  });

  describe('as tabelas', () => {
    it('as oito existem e toda tabela nova tem RLS ligada', () => {
      const criadas = [...semComentarios.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
      expect(criadas.sort()).toEqual([...TABELAS].sort());
      for (const t of TABELAS) expect(sql, t).toContain(`alter table public.${t} enable row level security;`);
    });

    it('os estados, autores, tipos e níveis do contrato', () => {
      expect(listaDepois(tabela('whatsapp_numero'), 'check (status in (')).toEqual(
        ['nao_conectado', 'aguardando_qr', 'conectado', 'desconectado', 'numero_diferente', 'recusado']);
      expect(listaDepois(tabela('whatsapp_conversa'), 'check (estado in (')).toEqual(['robo', 'aguardando_equipe', 'equipe']);
      const msg = tabela('whatsapp_mensagem');
      expect(listaDepois(msg, 'check (autor in (')).toEqual(
        ['cliente', 'robo', 'equipe_painel', 'equipe_celular', 'automacao', 'sistema']);
      expect(listaDepois(msg, 'check (tipo in (')).toEqual(
        ['texto', 'audio', 'imagem', 'documento', 'video', 'figurinha', 'localizacao', 'contato', 'enquete', 'outro']);
      expect(listaDepois(msg, 'check (midia_status in (')).toEqual(['pendente', 'baixada', 'grande_demais', 'nao_baixa', 'falhou']);
      expect(listaDepois(msg, 'check (status_envio in (')).toEqual(['pendente', 'servidor', 'entregue', 'lida', 'erro']);
      const envio = tabela('whatsapp_envio');
      expect(listaDepois(envio, 'check (origem in (')).toEqual(['robo', 'painel']);
      expect(listaDepois(envio, 'check (estado in (')).toEqual(['reservado', 'aceito', 'confirmado', 'erro', 'descartado']);
      expect(listaDepois(tabela('whatsapp_registro'), 'check (tipo in (')).toEqual(['erro', 'acao']);
    });

    it('um número por buffet, que não some com o buffet', () => {
      expect(tabela('whatsapp_numero')).toContain(
        'empresa_id           uuid not null unique references public.empresa(id) on delete restrict');
    });

    it('o segredo fica em tabela à parte, só em hash; o anterior convive por um prazo; um conectar por vez', () => {
      const segredo = tabela('whatsapp_numero_segredo');
      expect(segredo).toMatch(/segredo_webhook_hash\s+text not null/);
      expect(segredo).toContain("check (segredo_webhook_hash ~ '^[0-9a-f]{64}$')");
      expect(segredo).toMatch(/segredo_anterior_hash\s+text,/);
      expect(segredo).toContain("check (segredo_anterior_hash ~ '^[0-9a-f]{64}$')");
      expect(segredo).toMatch(/segredo_anterior_ate\s+timestamptz,/);
      expect(segredo).toMatch(/conectando_ate\s+timestamptz,/);
      expect(tabela('whatsapp_numero')).not.toMatch(/token|segredo|apikey/);
    });

    it('a mensagem guarda o texto de antes da edição e marca o que veio do histórico', () => {
      const msg = tabela('whatsapp_mensagem');
      expect(msg).toMatch(/texto_original\s+text,/);
      expect(msg).toMatch(/do_historico\s+boolean not null default false,/);
      expect(tabela('whatsapp_conversa')).toMatch(/ultima_do_cliente_recebida_em timestamptz,/);
      expect(tabela('whatsapp_entrada')).toMatch(/proxima_em\s+timestamptz,/);
    });

    it('a conversa amarra cliente e negócio ao mesmo buffet e solta só o id', () => {
      const conversa = tabela('whatsapp_conversa');
      expect(conversa).toContain('foreign key (lead_id, empresa_id)\n    references public.fato_lead (id, empresa_id) on delete set null (lead_id)');
      expect(conversa).toContain('foreign key (cliente_id, empresa_id)\n    references public.dim_cliente (id, empresa_id) on delete set null (cliente_id)');
      expect(sql).toContain('alter table public.dim_cliente add constraint dim_cliente_id_empresa unique (id, empresa_id);');
      expect(sql.indexOf('dim_cliente_id_empresa unique')).toBeLessThan(sql.indexOf('create table if not exists public.whatsapp_conversa'));
      expect(conversa).toContain('unique (numero_id, telefone)');
      expect(conversa).toContain('unique (numero_id, lid)');
    });

    it('as uniques que deixam o webhook repetido sem duplicar', () => {
      expect(tabela('whatsapp_mensagem')).toContain('unique (numero_id, wa_id, de_mim)');
      expect(tabela('whatsapp_envio')).toContain('unique (numero_id, wa_id)');
      expect(tabela('whatsapp_entrada')).toContain('unique (instance_name, evento, chave)');
      expect(sql).toContain('on public.whatsapp_entrada (recebido_em) where processado_em is null;');
      // As páginas da tela continuam do par (hora, id) e do trio (enviada, recebida, id).
      expect(sql).toContain('on public.whatsapp_conversa (empresa_id, ultima_mensagem_em desc nulls last, id desc);');
      expect(sql).toContain('on public.whatsapp_mensagem (conversa_id, enviada_em desc, recebida_em desc, id desc);');
    });
  });

  describe('quem lê e quem escreve', () => {
    it('nenhum grant de escrita para authenticated nem nada para anon', () => {
      const grants = [...semComentarios.matchAll(/grant ([^;]*?) on ([^;]*?) to ([^;]*);/g)];
      for (const [, privilegios, alvo, quem] of grants) {
        expect(quem, alvo).not.toMatch(/\banon\b/);
        if (/\bauthenticated\b/.test(quem)) {
          expect(privilegios.trim(), alvo).toMatch(/^(select|execute|select \([^)]*\))$/);
        }
      }
      expect(semComentarios).not.toMatch(/grant[^;]*\b(insert|update|delete|truncate|all)\b[^;]*to[^;]*authenticated/i);
      // Os default privileges do Supabase dão tudo na criação: o revoke tira de todas.
      const bloco = sql.slice(sql.indexOf('-- 5. QUEM LÊ E QUEM ESCREVE'));
      expect(bloco).toContain(`foreach _t in array array[\n    ${TABELAS.slice(0, 4).map((t) => `'${t}'`).join(', ')},\n`
        + `    ${TABELAS.slice(4).map((t) => `'${t}'`).join(', ')}\n  ] loop`);
      expect(bloco).toContain("execute format('revoke all on public.%I from public, anon, authenticated', _t);");
    });

    it('as políticas são só de leitura, com a função em (select ...), uma por tabela com tela', () => {
      const politicas = [...semComentarios.matchAll(/create policy (\w+) on (\S+) for (\w+) to (\w+)\n\s*using \(([^;]*)\);/g)];
      expect(politicas.map((p) => p[2]).sort()).toEqual([
        'public.whatsapp_conversa', 'public.whatsapp_leitura', 'public.whatsapp_mensagem',
        'public.whatsapp_numero', 'public.whatsapp_registro', 'storage.objects',
      ]);
      const contar = (texto: string, trecho: string) => texto.split(trecho).length - 1;
      for (const [, nome, , cmd, papel, usando] of politicas) {
        expect(cmd, nome).toBe('select');
        expect(papel, nome).toBe('authenticated');
        expect(usando, nome).toContain('(select private.empresa_conversas())');
        // Toda chamada de função dentro de (select ...): avaliada uma vez por consulta.
        for (const f of ['private.empresa_conversas()', 'private.nivel_conversas()', 'auth.uid()']) {
          expect(contar(usando, f), `${nome}: ${f}`).toBe(contar(usando, `(select ${f})`));
        }
      }
      expect(sql).toContain("using (empresa_id = (select private.empresa_conversas()) and usuario_id = (select auth.uid()));");
      expect(sql).toContain("using (empresa_id = (select private.empresa_conversas()) and (select private.nivel_conversas()) = 'administra');");
    });

    it('o que é só do servidor não tem política nem grant para a tela', () => {
      for (const t of SO_SERVIDOR) {
        expect(semComentarios, t).not.toMatch(new RegExp(`create policy \\w+ on public\\.${t}\\b`));
        expect(semComentarios, t).not.toMatch(new RegExp(`grant [^;]* on public\\.${t} to authenticated`));
      }
    });

    it('o número é lido por coluna, sem nada sensível', () => {
      const m = semComentarios.match(/grant select \(([^)]*)\)\s*on public\.whatsapp_numero to authenticated;/);
      expect(m).not.toBeNull();
      const colunas = m![1].split(',').map((c) => c.trim());
      const doCreate = [...tabela('whatsapp_numero').matchAll(/^ {2}([a-z_]+)\s+(uuid|text|boolean|timestamptz)/gm)].map((x) => x[1]);
      expect(colunas.sort()).toEqual(doCreate.sort());
    });
  });

  describe('os gatilhos', () => {
    it('gravam como postgres com search_path vazio e não viram RPC', () => {
      for (const nome of GATILHOS) {
        const topo = cabecalho(funcao(nome));
        expect(topo, nome).toContain('returns trigger');
        expect(topo, nome).toContain('security definer');
        expect(topo, nome).toContain("set search_path = ''");
        expect(sql, nome).toContain(`revoke execute on function ${nome}() from public, anon, authenticated;`);
      }
    });

    it('o buffet vem do número (e da conversa, na leitura); mandado diferente é erro', () => {
      const numero = funcao('private.whatsapp_carimbo_pelo_numero');
      expect(numero).toContain('select n.empresa_id into _empresa from public.whatsapp_numero n where n.id = new.numero_id;');
      expect(numero).toContain('if new.empresa_id is not null and new.empresa_id <> _empresa then');
      expect(numero).toContain('new.empresa_id := _empresa;');
      expect(numero).toContain('if new.numero_id is distinct from old.numero_id or new.empresa_id is distinct from old.empresa_id then');
      const conversa = funcao('private.whatsapp_carimbo_pela_conversa');
      expect(conversa).toContain('select c.empresa_id into _empresa from public.whatsapp_conversa c where c.id = new.conversa_id;');
      for (const t of ['whatsapp_conversa', 'whatsapp_mensagem', 'whatsapp_envio']) {
        expect(sql, t).toMatch(new RegExp(`before insert or update on public\\.${t}\\n\\s+for each row execute function private\\.whatsapp_carimbo_pelo_numero\\(\\);`));
      }
      expect(sql).toMatch(/before insert or update on public\.whatsapp_leitura\n\s+for each row execute function private\.whatsapp_carimbo_pela_conversa\(\);/);
    });

    it('a prévia: o texto numa linha, o rótulo do tipo ou "Mensagem apagada", até 140', () => {
      const previa = funcao('private.whatsapp_previa');
      expect(cabecalho(previa)).toContain('immutable');
      expect(sql).toContain('revoke execute on function private.whatsapp_previa(text, text, boolean) from public, anon, authenticated;');
      expect(previa).toContain("when p_apagada then 'Mensagem apagada'");
      expect(previa).toContain("nullif(btrim(regexp_replace(coalesce(p_texto, ''), '\\s+', ' ', 'g')), '')");
      for (const [tipo, rotulo] of [['audio', 'Áudio'], ['imagem', 'Foto'], ['documento', 'Documento'], ['video', 'Vídeo'],
        ['figurinha', 'Figurinha'], ['localizacao', 'Localização'], ['contato', 'Contato'], ['enquete', 'Enquete']]) {
        expect(previa).toMatch(new RegExp(`when '${tipo}'\\s+then '${rotulo}'`));
      }
      expect(previa).toMatch(/end,\n\s+140\);/);
      expect(tabela('whatsapp_conversa')).toContain('check (char_length(ultima_mensagem_previa) <= 140)');
    });

    it('a mensagem nova põe a conversa em dia, só para a frente; a do histórico não acende o ponto', () => {
      const bloco = funcao('private.whatsapp_mensagem_na_conversa');
      expect(sql).toContain('after insert on public.whatsapp_mensagem\n  for each row execute function private.whatsapp_mensagem_na_conversa();');
      expect(bloco).toContain("case when new.enviada_em >= coalesce(c.ultima_mensagem_em, '-infinity'::timestamptz)");
      expect(bloco).toContain('_previa  text := private.whatsapp_previa(new.tipo, new.texto, new.apagada_em is not null);');
      expect(bloco).toContain("_cliente boolean := new.autor = 'cliente' and not new.do_historico;");
      expect(bloco).toContain("_equipe  boolean := new.autor in ('equipe_painel', 'equipe_celular');");
      // A chegada ao banco (o mesmo relógio da leitura) acende o ponto de não lida.
      expect(bloco).toContain('greatest(c.ultima_do_cliente_recebida_em, new.recebida_em)');
    });

    it('a edição e a apagada da última mensagem refazem a prévia', () => {
      const bloco = funcao('private.whatsapp_mensagem_mudou_na_conversa');
      expect(sql).toContain('after update of texto, apagada_em on public.whatsapp_mensagem\n'
        + '  for each row execute function private.whatsapp_mensagem_mudou_na_conversa();');
      expect(bloco).toContain('and (m.enviada_em, m.recebida_em) > (new.enviada_em, new.recebida_em)');
      expect(bloco).toContain('and c.ultima_mensagem_em = new.enviada_em');
    });

    it('atualizado_em pelo crm_touch nas tabelas que têm', () => {
      for (const t of ['whatsapp_numero', 'whatsapp_numero_segredo', 'whatsapp_conversa', 'whatsapp_envio']) {
        expect(sql, t).toMatch(new RegExp(`before update on public\\.${t}\\n\\s+for each row execute function public\\.crm_touch\\(\\);`));
      }
    });
  });

  describe('as RPCs', () => {
    it('security definer, search_path public, execute só para authenticated', () => {
      for (const [nome, args] of RPCS) {
        const topo = cabecalho(funcao(nome));
        expect(topo, nome).toContain('security definer');
        expect(topo, nome).toContain("set search_path to 'public'");
        expect(sql, nome).toContain(`revoke execute on function ${nome}(${args}) from public, anon;`);
        expect(sql, nome).toContain(`grant execute on function ${nome}(${args}) to authenticated;`);
      }
    });

    it('meu acesso: empresa_id só com nível; eh_dono é o dono de verdade', () => {
      const bloco = funcao('public.whatsapp_meu_acesso');
      expect(bloco).toContain("'empresa_id', case when a.nivel <> 'nao_ve' then u.empresa_id end,");
      expect(bloco).toContain("'eh_dono', a.nivel <> 'nao_ve' and coalesce(e.dono_user_id = auth.uid(), false))");
    });

    it('marcar lida: só conversa do buffet, só para a frente, nunca no futuro', () => {
      const bloco = funcao('public.whatsapp_marcar_lida');
      expect(bloco).toContain('p_ate timestamptz default now()');
      expect(bloco).toContain('v_ate     timestamptz := least(coalesce(p_ate, now()), now());');
      expect(bloco).toContain('where c.id = p_conversa and c.empresa_id = v_empresa');
      expect(bloco).toContain('do update set lida_ate = greatest(l.lida_ate, excluded.lida_ate)\n   where l.lida_ate < excluded.lida_ate;');
    });

    it('definir nível: administra e gestor, da mesma equipe, nunca o próprio, por merge', () => {
      const bloco = funcao('public.whatsapp_definir_nivel');
      expect(bloco).toContain("private.nivel_conversas() <> 'administra' or not private.e_gestor_crm()");
      expect(listaDepois(bloco, 'p_nivel not in (')).toEqual(NIVEIS);
      expect(bloco).toContain('and m.owner_id = v_dono');
      expect(bloco).toContain('if v_alvo.member_user_id = auth.uid()');
      expect(bloco).toContain("set permissions = m.permissions || jsonb_build_object('conversas', p_nivel)");
      // O crachá liga só em volta do update.
      const liga = bloco.indexOf("set_config('regra3.nivel_conversas_pela_central', 'sim', true)");
      const update = bloco.indexOf('update calendario.members m');
      const desliga = bloco.indexOf("set_config('regra3.nivel_conversas_pela_central', '', true)");
      expect(liga).toBeGreaterThan(-1);
      expect(liga).toBeLessThan(update);
      expect(update).toBeLessThan(desliga);
    });

    it('ignorar conversa e níveis da equipe: só quem administra', () => {
      expect(funcao('public.whatsapp_ignorar_conversa')).toContain("private.nivel_conversas() <> 'administra'");
      const niveis = funcao('public.whatsapp_niveis_da_equipe');
      expect(niveis).toContain('returns table (member_id uuid, nome text, nivel text, tem_login boolean)');
      expect(niveis).toContain("private.nivel_conversas() <> 'administra'");
      expect(niveis).toContain('where m.owner_id = v_dono');
    });
  });

  describe('o nível na equipe só muda pela central', () => {
    const bloco = funcao('private.nivel_conversas_so_pela_central');

    it('a chave só muda com o crachá ou sem login, e trocar o papel não a apaga', () => {
      expect(bloco).toContain("new.permissions := new.permissions || jsonb_build_object('conversas', old.permissions -> 'conversas');");
      expect(bloco).toContain("_pela_central boolean := coalesce(current_setting('regra3.nivel_conversas_pela_central', true), '') = 'sim';");
      expect(bloco).toContain('if auth.uid() is null or _pela_central then\n    return new;');
      expect(bloco).toContain("raise exception 'O nível de conversas só muda em Minha equipe");
      expect(sql).toContain('before insert or update of permissions on calendario.members\n'
        + '  for each row execute function private.nivel_conversas_so_pela_central();');
    });

    it('o papel não sobe o nível, a não ser pelo dono da equipe (o admin rebaixado não promove um colega)', () => {
      const libera = bloco.indexOf('if auth.uid() is null or _pela_central then');
      const inicio = bloco.indexOf('if auth.uid() is distinct from new.owner_id then');
      expect(inicio).toBeGreaterThan(libera);
      const porta3 = bloco.slice(inicio);
      expect(bloco).toContain(`_ordem        constant text[] := array[${NIVEIS.map((n) => `'${n}'`).join(', ')}];`);
      expect(porta3).toContain('if array_position(_ordem, private.nivel_conversas_do_membro(new.permissions))\n'
        + '         > array_position(_ordem, private.nivel_conversas_do_membro(old.permissions)) then');
      expect(porta3).toContain("|| jsonb_build_object('conversas', private.nivel_conversas_do_membro(old.permissions));");
      // No insert de quem não é o dono, a pessoa nasce sem ver as conversas.
      expect(porta3).toContain("elsif private.nivel_conversas_do_membro(new.permissions) <> 'nao_ve' then");
      expect(porta3).toContain("new.permissions := new.permissions || jsonb_build_object('conversas', 'nao_ve');");
    });
  });

  it("a funcionalidade 'conversas' entre as que abrem tela, com o mesmo revoke", () => {
    const m = sql.match(/function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/);
    expect(m).not.toBeNull();
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toContain('conversas');
    expect(sql).toContain('revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;');
    // A amarra com FUNCIONALIDADES (src/lib/permissoes.ts) está em email-validacao.test.ts.
  });

  it('o bucket: privado, 5 MB, os tipos do contrato, leitura pela primeira pasta', () => {
    const bucket = sql.slice(sql.indexOf('insert into storage.buckets'), sql.indexOf('drop policy if exists whatsapp_midia_leitura'));
    expect(bucket).toContain("'whatsapp-midia', 'whatsapp-midia', false,");
    expect(bucket).toContain('5242880');
    const tipos = [...bucket.slice(bucket.indexOf('array[')).matchAll(/'([a-z]+\/[a-z0-9.+-]+)'/g)].map((x) => x[1]);
    expect(tipos).toEqual(['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr',
      'image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
    expect(sql).toContain("(storage.foldername(name))[1] = (select private.empresa_conversas())::text");
    expect(semComentarios).not.toMatch(/create policy \w+ on storage\.objects for (insert|update|delete|all)/);
  });

  it('as três tabelas na publicação, sem replica identity full', () => {
    const bloco = sql.slice(sql.indexOf('-- 10. O TEMPO REAL'), sql.indexOf('-- 11. A TRAVA FINAL'));
    expect(bloco).toContain(`foreach _t in array array[${NA_PUBLICACAO.map((t) => `'${t}'`).join(', ')}] loop`);
    expect(bloco).toContain("where pubname = 'supabase_realtime'");
    expect(bloco).toContain("execute format('alter publication supabase_realtime add table public.%I', _t);");
    expect(semComentarios).not.toMatch(/replica identity full/i);
  });

  it('as tabelas só crescem: nada de delete na migração', () => {
    expect(semComentarios).not.toMatch(/delete from public\.whatsapp_/);
  });

  it('a conferência à mão prova RLS, políticas, grants, publicação e execute', () => {
    const conferencia = sql.slice(sql.indexOf('-- Conferência (rodar à mão'));
    expect(conferencia).toContain('relrowsecurity');
    expect(conferencia).toContain("~* 'admin|has_role'");
    expect(conferencia).toContain('information_schema.role_table_grants');
    expect(conferencia).toContain('information_schema.column_privileges');
    expect(conferencia).toContain("pubname = 'supabase_realtime'");
    expect(conferencia).toContain("has_function_privilege('authenticated', 'private.nivel_conversas()', 'execute')");
    expect(conferencia).toContain("has_function_privilege('authenticated', 'private.empresa_conversas()', 'execute')");
  });
});

describe('o rollback', () => {
  const semComentariosRb = tirarComentarios(rollback);

  it('desfaz tudo o que a migração cria, sem cascade', () => {
    for (const t of TABELAS) expect(rollback, t).toContain(`drop table if exists public.${t};`);
    for (const [nome, args] of RPCS) expect(rollback, nome).toContain(`drop function if exists ${nome}(${args});`);
    for (const nome of GATILHOS) expect(rollback, nome).toContain(`drop function if exists ${nome}();`);
    for (const nome of [
      'private.empresa_conversas()', 'private.nivel_conversas()', 'private.nivel_conversas_do_membro(jsonb)',
      'private.whatsapp_previa(text, text, boolean)',
    ]) {
      expect(rollback, nome).toContain(`drop function if exists ${nome};`);
    }
    expect(rollback).toContain('drop trigger if exists trg_membro_nivel_conversas on calendario.members;');
    expect(rollback).toContain('drop policy if exists whatsapp_midia_leitura on storage.objects;');
    expect(rollback).toContain('alter table public.dim_cliente drop constraint if exists dim_cliente_id_empresa;');
    expect(semComentariosRb).not.toMatch(/cascade/i);
    expect(rollback).not.toContain(TRAVESSAO);
  });

  it('as políticas saem antes das funções que elas usam', () => {
    expect(rollback.indexOf('drop policy if exists whatsapp_midia_leitura')).toBeLessThan(rollback.indexOf('drop function if exists private.empresa_conversas()'));
    expect(rollback.indexOf('drop table if exists public.whatsapp_numero;')).toBeLessThan(rollback.indexOf('drop function if exists private.empresa_conversas()'));
  });

  it("a lista de telas volta sem 'conversas'", () => {
    const m = rollback.match(/function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/);
    expect(m).not.toBeNull();
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toEqual(
      ['eventos', 'proximas_acoes', 'operacoes', 'operacoes_acoes', 'crm', 'financeiro', 'solucoes', 'meus_dados', 'equipe']);
  });

  it('diz que o desenho antigo foi apagado de propósito e aponta a migração dele', () => {
    expect(rollback).toContain('O DESENHO ANTIGO NÃO VOLTA');
    expect(rollback).toContain('20260817120000_whatsapp_agente.sql');
  });
});

describe('o agendador', () => {
  const comandos = tirarComentarios(agendador);

  it('nenhum segredo de verdade: só o marcador', () => {
    expect(agendador).toContain("'<WHATSAPP_FILA_SECRET>',");
    expect(agendador).toContain("'whatsapp_funcoes_url',");
    expect(agendador).toContain("'whatsapp_fila_secret',");
    expect(agendador).not.toMatch(/[0-9a-f]{32,}/);
    expect(agendador).not.toContain(TRAVESSAO);
  });

  it('a fila chama a whatsapp-entrada só quando há entrada parada e na vez dela', () => {
    const job = comandos.slice(comandos.indexOf("'whatsapp-fila',"), comandos.indexOf("'whatsapp-vigia',"));
    expect(job).toContain("'* * * * *',");
    expect(job).toContain("|| '/whatsapp-entrada'");
    expect(job).toContain("'x-fila-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'whatsapp_fila_secret')");
    expect(job).toContain("where e.processado_em is null\n       and e.recebido_em < now() - interval '1 minute'\n       and e.tentativas < 8\n"
      + '       and (e.proxima_em is null or e.proxima_em < now())');
  });

  it('o vigia chama a whatsapp-instancia com a ação vigiar só quando há número', () => {
    const job = comandos.slice(comandos.indexOf("'whatsapp-vigia',"), comandos.indexOf("'whatsapp-limpeza',"));
    expect(job).toContain("'3-59/10 * * * *',");
    expect(job).toContain("|| '/whatsapp-instancia'");
    expect(job).toContain("body := jsonb_build_object('acao', 'vigiar'),");
    expect(job).toContain('from public.whatsapp_numero n');
  });

  it('a limpeza diária: fila processada, histórico do cron e respostas do pg_net', () => {
    const job = comandos.slice(comandos.indexOf("'whatsapp-limpeza',"));
    expect(job).toContain("'17 3 * * *',");
    expect(job).toContain("delete from public.whatsapp_entrada where processado_em < now() - interval '7 days';");
    expect(job).toContain("delete from cron.job_run_details where end_time < now() - interval '7 days';");
    expect(job).toContain("delete from net._http_response where created < now() - interval '1 day';");
  });

  it('diz como desligar', () => {
    for (const job of ['whatsapp-fila', 'whatsapp-vigia', 'whatsapp-limpeza']) {
      expect(agendador).toContain(`select cron.unschedule('${job}');`);
    }
  });
});
