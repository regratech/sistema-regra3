// A migração 20261006220000 (pedido do dono, 06/10/2026; revista em
// 07/10/2026): o evento do buffet segue o modelo do admin. "Ele deveria seguir
// o que está no adm." Conferido no texto do SQL, sem banco (a migração não é
// aplicada por esta frente).
//
// O que se confere: a ligação (modelo_id) nas duas tabelas de ação, ligada
// por um gatilho BEFORE INSERT que nunca liga a ação do buffet nem a de outro
// dono, e gravada só pelo banco; os gatilhos das três tabelas de modelo e o da
// data do evento sugerido, que não disparam com mudança só de ordem; a
// religação quando o evento ou a operação troca de modelo; as regras do dono
// (a ação nova pelo prazo com a mesma conta de propagate_new_action, a
// mudança só onde o buffet não mexeu e só nos alvos de agora, a exclusão só
// do que está Pendente e intocado, a data só onde ainda é a antiga e com o
// índice único); a regra dos que já passaram (decisão de 07/10/2026: só segue
// quem ainda tem uma ação Pendente, numa função só usada por todas as listas
// de alvos); o ajuste único (k-ésima cópia, as linhas antigas religadas pela
// posição, o prazo e o texto antigos do admin trocados pelos do modelo, só o
// que nasceu depois entra, foto de antes, nada apagado); a higiene das
// funções internas; e o rollback desfazendo tudo na ordem certa.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261006220000_evento_segue_o_modelo.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261006220000_evento_segue_o_modelo.sql');
const pelaEntrega = ler('supabase/migrations/20261006210000_acao_nova_pelo_prazo.sql');
const ordenacao = ler('supabase/migrations/20261006120000_ordenacao_tabelas.sql');
const ordemDasAcoes = ler('supabase/migrations/20260915220000_ordem_das_acoes.sql');
const esquema = ler('supabase/migrations/20260723120000_calendario_schema.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O texto sem os comentários de linha, para as buscas não acharem texto de comentário. */
const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** O texto com os espaços juntados, para conferir sem depender da indentação. */
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();

/** O create function inteiro (schema.nome), do "create" até o fechamento do corpo. */
function funcao(texto: string, nomeCompleto: string): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function ${escapar(nomeCompleto)}\\(`));
  if (inicio < 0) throw new Error(`função ${nomeCompleto} não encontrada`);
  const resto = texto.slice(inicio);
  const m = resto.match(/\nas (\$[a-z]*\$)/);
  if (!m || m.index === undefined) throw new Error(`função ${nomeCompleto} sem corpo`);
  const tag = m[1];
  const abre = inicio + m.index + m[0].length;
  const fecha = texto.indexOf(`${tag};`, abre);
  if (fecha < 0) throw new Error(`função ${nomeCompleto} sem o fechamento ${tag};`);
  return texto.slice(inicio, fecha + tag.length + 1);
}

/** O corpo de uma função da migração, sem comentários e com os espaços juntados. */
const corpo = (nome: string) => junto(tirarComentarios(funcao(sql, nome)));

/**
 * O create function de uma migração antiga, onde o "as $$" pode vir na mesma
 * linha do cabeçalho (20260723120000), sem comentários, com os espaços
 * juntados e escrito do jeito desta migração: delimitador $fn$ e o
 * search_path sem aspas. É a régua do "a definição de antes, igual".
 */
function deAntes(texto: string, nome: string): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function ${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const m = texto.slice(inicio).match(/\sas (\$[a-z]*\$)/);
  if (!m || m.index === undefined) throw new Error(`função ${nome} sem corpo`);
  const fecha = texto.indexOf(`${m[1]};`, inicio + m.index + m[0].length);
  return junto(tirarComentarios(texto.slice(inicio, fecha + m[1].length + 1)))
    .replace("set search_path to 'calendario', 'public'", 'set search_path = calendario, public')
    .replace(/ as \$\$ /, ' as $fn$ ')
    .replace(/end; \$\$;$/, 'end; $fn$;');
}

/** A régua da regra 6 nos caminhos do calendário do admin: o evento dele segue, o do buffet só se ainda segue o modelo. */
const VIVO_OU_ADMIN = ' and (e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null))';
const VIVO_OU_ADMIN_SEM_ALIAS = ' and (user_id = auth.uid() or private.modelo_alvo_vivo(id, null))';
const VIVO_EVENTO = ' and private.modelo_alvo_vivo(e.id, null)';
const VIVA_OPERACAO = ' and private.modelo_alvo_vivo(null, o.id)';

/**
 * As funções de antes que a migração redefine só para pôr a régua da regra 6
 * na lista de alvos (seção 5b): o nome, a assinatura, de onde vem a definição
 * de antes, o trecho que entra e se é RPC (grant para o site) ou conta interna.
 */
const REDEFINIDAS: ReadonlyArray<{ nome: string; assinatura: string; origem: string; regua: string[]; rpc: boolean }> = [
  { nome: 'private.ordem_propagar_pacote', assinatura: 'text, text', origem: ordenacao,
    regua: ["and not exists (select 1 from private.modelo_do_evento(e.id) m where m.tipo = 'sugestao') ", VIVO_EVENTO, VIVA_OPERACAO], rpc: false },
  { nome: 'private.ordem_propagar_sugestao', assinatura: 'uuid', origem: ordenacao, regua: [VIVO_EVENTO], rpc: false },
  { nome: 'private.ordem_propagar_tipo_operacao', assinatura: 'text', origem: ordenacao, regua: [VIVA_OPERACAO], rpc: false },
  { nome: 'calendario.ordenar_bloco_evento', assinatura: 'uuid, text, uuid[], text, text', origem: ordenacao, regua: [VIVO_EVENTO], rpc: true },
  { nome: 'calendario.propagate_action_order', assinatura: 'text, date, text, jsonb', origem: ordenacao, regua: [VIVO_OU_ADMIN], rpc: true },
  { nome: 'calendario.propagate_category_order', assinatura: 'text, date, jsonb', origem: ordemDasAcoes, regua: [VIVO_OU_ADMIN], rpc: true },
  { nome: 'calendario.propagate_new_action', assinatura: 'text, date, text, text, integer', origem: pelaEntrega, regua: [VIVO_OU_ADMIN_SEM_ALIAS], rpc: true },
  { nome: 'calendario.propagate_action_update', assinatura: 'text, date, text, text, text, integer, date', origem: esquema, regua: [VIVO_OU_ADMIN], rpc: true },
  { nome: 'calendario.propagate_delete_action_category', assinatura: 'text, date, text', origem: esquema, regua: [VIVO_OU_ADMIN_SEM_ALIAS], rpc: true },
  // A data é reescrita (a entrega é recalculada em quem mudou): conferida à parte.
  { nome: 'calendario.propagate_event_date', assinatura: 'text, date, date', origem: esquema, regua: [], rpc: true },
];

const codigo = junto(tirarComentarios(sql));
const desfaz = junto(tirarComentarios(rollback));
const TRAVESSOES = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];

/** Todas as funções que a migração cria, com a assinatura (os tipos dos argumentos). */
const FUNCOES: ReadonlyArray<readonly [string, string]> = [
  ['private.modelo_do_evento', 'uuid'],
  ['private.modelo_linhas_do_evento', 'uuid'],
  ['private.modelo_da_operacao', 'uuid'],
  ['private.modelo_linhas_da_operacao', 'uuid'],
  ['private.modelo_alvo_vivo', 'uuid, uuid'],
  ['private.modelo_eventos_da_sugestao', 'uuid'],
  ['private.modelo_eventos_do_pacote', 'text, text'],
  ['private.modelo_operacoes_do_pacote', 'text, text'],
  ['private.modelo_operacoes_do_tipo', 'text'],
  ['private.modelo_lugar_no_evento', 'uuid, text, integer, uuid, boolean'],
  ['private.modelo_lugar_na_operacao', 'uuid, text, integer, uuid, boolean'],
  ['private.modelo_alinhar_etapas_evento', 'uuid'],
  ['private.modelo_alinhar_etapas_operacao', 'uuid'],
  ['private.modelo_renomear_etapa_evento', 'uuid, text, text'],
  ['private.modelo_renomear_etapa_operacao', 'uuid, text, text'],
  ['private.modelo_levar_ao_evento', 'uuid, uuid, boolean'],
  ['private.modelo_levar_a_operacao', 'uuid, uuid, boolean'],
  ['private.modelo_religar_evento', 'uuid'],
  ['private.modelo_religar_operacao', 'uuid'],
  ['private.modelo_mudar_ligadas', 'uuid, text, text, text, text, integer, integer, boolean, uuid[], uuid[]'],
  ['private.modelo_desligar', 'uuid, text, integer, uuid[], uuid[]'],
  ['private.modelo_data_dos_eventos', 'uuid, date, text, date, boolean'],
  ['private.modelo_liga_acao', ''],
  ['private.modelo_liga_acao_da_operacao', ''],
  ['private.modelo_id_so_do_banco', ''],
  ['private.modelo_sugestao_novas', ''],
  ['private.modelo_pacote_novas', ''],
  ['private.modelo_tipo_novas', ''],
  ['private.modelo_sugestao_mudou', ''],
  ['private.modelo_pacote_mudou', ''],
  ['private.modelo_tipo_mudou', ''],
  ['private.modelo_data_mudou', ''],
  ['private.modelo_evento_mudou', ''],
  ['private.modelo_operacao_mudou', ''],
  ['private.modelo_tipo_trocou_pacote', ''],
];

/** A única função que roda como quem chama: ela precisa ver se o update veio da API. */
const INVOKER = 'private.modelo_id_so_do_banco';

/** Os create trigger da migração: nome, tabela e o comando inteiro. */
const GATILHOS = [...codigo.matchAll(/create trigger (\w+) [^;]*? on (calendario\.\w+) [^;]*;/g)]
  .map((m) => ({ nome: m[1], tabela: m[2], comando: m[0] }));

/** A conta de propagate_new_action (20261006210000) com os nomes das funções daqui. */
const daEntrega = junto(tirarComentarios(funcao(pelaEntrega, 'calendario.propagate_new_action')));
const comNomesDoEvento = (t: string) => t
  .replace(/_evt\.event_date/g, '_data')
  .replace(/_evt\.id/g, '_event_id')
  .replace(/_category_key/g, '_bloco')
  .replace(/_days_to_delivery/g, '_dias');

/** Um trecho de `texto` entre `de` e `ate` (inclusive). */
function trecho(texto: string, de: string, ate: string): string {
  const i = texto.indexOf(de);
  if (i < 0) throw new Error(`início não encontrado: ${de}`);
  const f = texto.indexOf(ate, i);
  if (f < 0) throw new Error(`fim não encontrado: ${ate}`);
  return texto.slice(i, f + ate.length);
}

const MARCA = trecho(daEntrega, "_outra := false; if to_regclass('calendario.ordem_propria') is not null then", ') into _outra; end if;');
const LUGAR = trecho(daEntrega, 'with etapa as (', 'into _vaga;');
const ABRE_A_VAGA = trecho(daEntrega, 'update calendario.actions a set sort_order = d.pos', 'and a.sort_order is distinct from d.pos;');

/** O bloco do ajuste único (o primeiro do $$ ... end; $$; da migração). */
const ajuste = trecho(codigo, 'do $$', 'end; $$;');

describe('migração 20261006220000: o evento do buffet segue o modelo do admin', () => {
  it('a ligação: modelo_id nas duas tabelas de ação, sem FK, com índice', () => {
    expect(codigo).toContain('alter table calendario.actions add column if not exists modelo_id uuid;');
    expect(codigo).toContain('alter table calendario.operacao_acoes add column if not exists modelo_id uuid;');
    // Sem FK: a linha pode ser de três tabelas.
    expect(codigo).not.toMatch(/modelo_id uuid (not null )?references/);
    expect(codigo).toContain('create index if not exists idx_actions_modelo on calendario.actions (modelo_id) where modelo_id is not null;');
    expect(codigo).toContain('create index if not exists idx_operacao_acoes_modelo on calendario.operacao_acoes (modelo_id) where modelo_id is not null;');
  });

  it('toda função nova é interna; as de antes que ganham a régua da regra 6 mantêm assinatura e grants', () => {
    const criadas = [...codigo.matchAll(/create or replace function ([\w.]+)\(/g)].map((m) => m[1]).sort();
    expect(criadas).toEqual([...FUNCOES.map(([n]) => n), ...REDEFINIDAS.map((r) => r.nome)].sort());
    // No schema exposto pela API, só as RPCs que já existiam (nenhuma nova).
    const daApi = criadas.filter((n) => n.startsWith('calendario.'));
    expect(daApi).toEqual(REDEFINIDAS.filter((r) => r.rpc).map((r) => r.nome).sort());
    for (const [nome, assinatura] of FUNCOES) {
      const f = corpo(nome);
      const modo = nome === INVOKER ? 'security invoker' : 'security definer';
      expect(f, nome).toContain(`${modo} set search_path = calendario, public as $fn$`);
      expect(codigo, nome).toContain(`revoke execute on function ${nome}(${assinatura}) from public, anon, authenticated;`);
    }
    for (const r of REDEFINIDAS) {
      expect(corpo(r.nome), r.nome).toContain('security definer set search_path = calendario, public as $fn$');
      if (r.rpc) {
        // Os grants de sempre (20260811120000): o site logado chama, anon não.
        expect(codigo, r.nome).toContain(`revoke execute on function ${r.nome}(${r.assinatura}) from public, anon;`);
        expect(codigo, r.nome).toContain(`grant execute on function ${r.nome}(${r.assinatura}) to authenticated, service_role;`);
      } else {
        expect(codigo, r.nome).toContain(`revoke execute on function ${r.nome}(${r.assinatura}) from public, anon, authenticated;`);
      }
    }
    expect(codigo).not.toMatch(/grant execute on function private\./);
    // A trava do admin não é tocada.
    expect(codigo).not.toMatch(/function calendario\.acao_trava_do_admin/);
  });

  it('a ação nasce ligada (BEFORE INSERT), venha de onde vier, e a do buffet ou de outro dono nunca', () => {
    expect(codigo).toContain(
      'create trigger actions_liga_ao_modelo before insert on calendario.actions for each row execute function private.modelo_liga_acao();');
    expect(codigo).toContain(
      'create trigger operacao_acoes_liga_ao_modelo before insert on calendario.operacao_acoes for each row execute function private.modelo_liga_acao_da_operacao();');
    for (const [nome, dono] of [
      ['private.modelo_liga_acao', 'select e.user_id from calendario.events e where e.id = new.event_id'],
      ['private.modelo_liga_acao_da_operacao', 'select o.user_id from calendario.operacoes o where o.id = new.operacao_id'],
    ] as const) {
      const f = corpo(nome);
      // A criada pelo buffet nunca é ligada; nem a de outro dono (o RLS confere só user_id).
      expect(f).toContain('if coalesce(new.is_user_created, false) then new.modelo_id := null; return new; end if;');
      expect(f).toContain(`if new.user_id is distinct from (${dono}) then new.modelo_id := null; return new; end if;`);
      // A linha que o banco está levando já foi conferida: o modelo não é lido de novo.
      expect(f).toContain("new.modelo_id::text = coalesce(current_setting('regra3.modelo_levando', true), '') then return new; end if;");
      // Entre cópias de um texto repetido, a de mesmo prazo primeiro; depois a ordem do modelo.
      expect(f).toContain('order by (t.days_to_delivery is not distinct from new.days_to_delivery) desc, t.sort_order, t.created_at, t.id limit 1;');
      expect(f).toContain('new.modelo_id := _linha; return new;');
      // Só lê: o gatilho de antes do insert não grava em tabela nenhuma.
      expect(f).not.toMatch(/\b(insert into|update calendario|delete from)\b/);
    }
    const ev = corpo('private.modelo_liga_acao');
    expect(ev).toContain('and not exists (select 1 from calendario.actions a where a.event_id = new.event_id and a.modelo_id = s.id) order by (s.days_to_delivery is not distinct from new.days_to_delivery) desc, s.sort_order, s.created_at, s.id limit 1;');
    // A ligação que veio pronta (evento duplicado) só vale se a linha é deste modelo e está livre.
    expect(ev).toContain('if exists (select 1 from private.modelo_linhas_do_evento(new.event_id) l where l.linha = new.modelo_id) and not exists (select 1 from calendario.actions a where a.event_id = new.event_id and a.modelo_id = new.modelo_id) then return new; end if; new.modelo_id := null;');
  });

  it('só o banco grava modelo_id: o update que vem da API não muda a coluna', () => {
    for (const tabela of ['actions', 'operacao_acoes']) {
      expect(codigo).toContain(
        `create trigger ${tabela}_modelo_id_so_do_banco before update of modelo_id on calendario.${tabela} for each row when (old.modelo_id is distinct from new.modelo_id) execute function private.modelo_id_so_do_banco();`);
    }
    expect(corpo(INVOKER)).toContain("if current_user in ('anon', 'authenticated') then new.modelo_id := old.modelo_id; end if; return new;");
  });

  it('o modelo de cada um é o das propagações de ordem: sugestão com ações, senão pacote', () => {
    const doEvento = corpo('private.modelo_do_evento');
    expect(doEvento).toContain('where s.id = e.suggested_event_id and exists (select 1 from calendario.suggested_event_actions sa where sa.suggested_event_id = s.id)');
    // O antigo, de antes da ligação: mesmo nome e data, vindo do admin.
    expect(doEvento).toContain('where e.suggested_event_id is null and coalesce(e.is_user_created, false) = false and s.name = e.name and s.event_date = e.event_date');
    // A mesma regra de private.ordem_propagar_sugestao (20261006120000).
    expect(junto(tirarComentarios(funcao(ordenacao, 'private.ordem_propagar_sugestao')))).toContain(
      'or (e.suggested_event_id is null and coalesce(e.is_user_created, false) = false and e.name = _s.name and e.event_date = _s.event_date))');
    expect(corpo('private.modelo_eventos_da_sugestao')).toContain(
      'or (e.suggested_event_id is null and coalesce(e.is_user_created, false) = false and e.name = s.name and e.event_date = s.event_date)');
    // Um evento nunca segue os dois: os alvos do pacote passam pelo mesmo modelo_do_evento.
    expect(corpo('private.modelo_eventos_do_pacote')).toContain("and m.tipo = 'pacote' and");
    expect(corpo('private.modelo_eventos_da_sugestao')).toContain("and m.tipo = 'sugestao' and m.sugestao = s.id and");
    // O evento criado pelo buffet só segue enquanto tiver ações do método (o vazio não recebe o pacote inteiro).
    const soComMetodo = '(coalesce(e.is_user_created, false) = false or exists (select 1 from calendario.actions a where a.event_id = e.id and a.user_id = e.user_id and coalesce(a.is_user_created, false) = false))';
    expect(corpo('private.modelo_eventos_do_pacote')).toContain(soComMetodo);
    expect(corpo('private.modelo_eventos_da_sugestao')).toContain(soComMetodo);
    // Operação: o pacote quando o tipo aponta para um, senão as ações padrão do tipo.
    expect(corpo('private.modelo_da_operacao')).toContain(
      "case when t.pacote_categoria is not null and t.pacote_subcategoria is not null then 'pacote' else 'tipo' end");
    expect(corpo('private.modelo_operacoes_do_tipo')).toContain(
      'and not (t.pacote_categoria is not null and t.pacote_subcategoria is not null)');
    // O modelo é lido uma vez em cada leitura das linhas.
    expect(corpo('private.modelo_linhas_do_evento')).toContain('with m as materialized ( select * from private.modelo_do_evento(_event_id) )');
    expect(corpo('private.modelo_linhas_da_operacao')).toContain('with m as materialized ( select * from private.modelo_da_operacao(_operacao_id) )');
  });

  it('a ordem do pacote pula o evento que segue um evento sugerido (a mesma divisão do conteúdo)', () => {
    const antes = junto(tirarComentarios(funcao(ordenacao, 'private.ordem_propagar_pacote')));
    const agora = corpo('private.ordem_propagar_pacote');
    const pula = "and not exists (select 1 from private.modelo_do_evento(e.id) m where m.tipo = 'sugestao') ";
    expect(agora).toContain(pula);
    // O resto é a definição de 20261006120000, igual, mais a régua da regra 6 (conferida abaixo).
    expect(agora.replace(pula, '').replace(VIVO_EVENTO, '').replace(VIVA_OPERACAO, '')).toBe(antes);
  });

  it('o que já passou sem nada Pendente também fica de fora da ordem das telas de modelo e do admin publicando pelo calendário dele', () => {
    for (const r of REDEFINIDAS.filter((x) => x.regua.length > 0)) {
      const agora = corpo(r.nome);
      // A régua entra na lista de alvos, uma vez cada trecho.
      for (const t of r.regua) {
        expect(agora.split(t).length - 1, `${r.nome}: ${t}`).toBe(1);
      }
      // O resto é a definição de antes, igual.
      const semRegua = r.regua.reduce((t, x) => t.replace(x, ''), agora);
      expect(semRegua, r.nome).toBe(deAntes(r.origem, r.nome));
    }
    // A ordem das telas de modelo: a conta do aviso ("aplicada em N eventos") também deixa o passado de fora.
    expect(corpo('private.ordem_propagar_sugestao')).toContain(`${VIVO_EVENTO} loop perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true); _n := _n + 1;`);
    expect(corpo('private.ordem_propagar_tipo_operacao')).toContain(`${VIVA_OPERACAO} loop perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo); _n := _n + 1;`);
    // O admin ordenando no PRÓPRIO calendário: a régua só na descida para os outros buffets.
    expect(corpo('calendario.ordenar_bloco_evento')).toContain(
      `where p.event_id = e.id and p.bloco = _bloco)${VIVO_EVENTO} loop perform private.ordem_encaixar_bloco_evento(_alvo, _bloco, _textos);`);
    // Apagar a etapa no calendário do admin: o dele sempre (é aqui que ela sai dele), o do buffet só se ainda segue.
    expect(corpo('calendario.propagate_delete_action_category')).toContain(
      `and event_id in (select id from calendario.events where name = _event_name and event_date = _event_date${VIVO_OU_ADMIN_SEM_ALIAS});`);
    // A data: a régua olha o evento antes de mudar; a entrega é recalculada em quem mudou, mesmo que a data nova já tenha passado.
    const data = corpo('calendario.propagate_event_date');
    expect(data).toContain(`with movidos as ( update calendario.events set event_date = _new_date, updated_at = now() where name = _event_name and event_date = _old_date${VIVO_OU_ADMIN_SEM_ALIAS} returning id ) select coalesce(array_agg(m.id), '{}'::uuid[]) into _movidos from movidos m;`);
    expect(data).toContain('where a.event_id = e.id and e.name = _event_name and e.event_date = _new_date and a.days_to_delivery is not null and (e.id = any (_movidos) or e.user_id = auth.uid() or private.modelo_alvo_vivo(e.id, null));');
    expect(data).toContain("if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;");
    expect(data).toContain('set delivery_date = _new_date - a.days_to_delivery, updated_at = now()');
    // O cadeado (propagate_trava_*) e os dados do evento que não são ação continuam como estavam.
    expect(codigo).not.toMatch(/function calendario\.propagate_(trava_acao|trava_operacao|event_name|category|sales_potential|suggestion|has_actions|new_event)\(/);
  });

  it('os gatilhos do modelo não disparam com mudança só de ordem, e a ação nova desce uma vez por comando', () => {
    const quando = (etapa: string) => `for each row when (old.what_to_do is distinct from new.what_to_do or old.days_to_delivery is distinct from new.days_to_delivery or old.${etapa} is distinct from new.${etapa})`;
    expect(codigo).toContain(
      `create trigger suggested_event_actions_mudanca_desce after update of what_to_do, days_to_delivery, category_key on calendario.suggested_event_actions ${quando('category_key')} execute function private.modelo_sugestao_mudou();`);
    expect(codigo).toContain(
      `create trigger action_templates_mudanca_desce after update of what_to_do, days_to_delivery, category_key on calendario.action_templates ${quando('category_key')} execute function private.modelo_pacote_mudou();`);
    expect(codigo).toContain(
      `create trigger operacao_templates_mudanca_desce after update of what_to_do, days_to_delivery, bloco on calendario.operacao_templates ${quando('bloco')} execute function private.modelo_tipo_mudou();`);
    expect(codigo).toContain(
      'create trigger suggested_events_data_desce after update of event_date on calendario.suggested_events for each row when (old.event_date is distinct from new.event_date) execute function private.modelo_data_mudou();');
    // Nenhum gatilho olha a ordem nem o cadeado (o cadeado desce por propagate_trava_*).
    for (const g of GATILHOS) {
      expect(g.comando, g.nome).not.toMatch(/sort_order|category_order|editable|hideable|campos_extras/);
    }
    // A ação nova: um gatilho por comando, os alvos lidos uma vez; a linha sem texto não desce.
    for (const [tabela, fn] of [
      ['suggested_event_actions', 'modelo_sugestao_novas'],
      ['action_templates', 'modelo_pacote_novas'],
      ['operacao_templates', 'modelo_tipo_novas'],
    ] as const) {
      expect(codigo).toContain(
        `create trigger ${tabela}_acao_nova_desce after insert on calendario.${tabela} referencing new table as novas for each statement execute function private.${fn}();`);
      expect(corpo(`private.${fn}`)).toContain("from novas n where btrim(n.what_to_do) <> ''");
      expect(codigo).toContain(`create trigger ${tabela}_exclusao_desce after delete on calendario.${tabela} for each row`);
    }
    expect(GATILHOS).toHaveLength(17);
  });

  it('o evento ou a operação que troca de modelo tem a ligação refeita', () => {
    expect(codigo).toContain(
      'create trigger events_religa_ao_modelo after update of suggested_event_id, event_category, event_subcategory, name, event_date, is_user_created on calendario.events for each row');
    expect(codigo).toContain(
      'create trigger operacoes_religa_ao_modelo after update of tipo_key on calendario.operacoes for each row when (old.tipo_key is distinct from new.tipo_key) execute function private.modelo_operacao_mudou();');
    expect(codigo).toContain(
      'create trigger operacao_tipos_religa_ao_modelo after update of pacote_categoria, pacote_subcategoria on calendario.operacao_tipos for each row');
    for (const [nome, chave, outra] of [
      ['private.modelo_religar_evento', 'a', 'coalesce(s.what_to_do, t.what_to_do, a.what_to_do) as texto'],
      ['private.modelo_religar_operacao', 'oa', 'coalesce(t.what_to_do, p.what_to_do, oa.what_to_do) as texto'],
    ] as const) {
      const f = corpo(nome);
      // A ligação a uma linha de fora vai para a linha de agora com o texto da linha ANTIGA.
      expect(f).toContain(outra);
      expect(f).toContain('left join livres v on f.pode and v.bloco = f.bloco and v.texto = f.texto and v.k = f.k');
      // Nunca a do buffet nem a de outro dono.
      expect(f).toContain(`(${chave}.user_id = _dono and coalesce(${chave}.is_user_created, false) = false) as pode`);
      // Só a ligação muda: nada é inserido nem apagado.
      expect(f).not.toMatch(/\b(insert into|delete from)\b/);
    }
    // Ganhar ações no evento sugerido (o pacote importado) religa antes de levar as linhas.
    const novas = corpo('private.modelo_sugestao_novas');
    expect(novas.indexOf('perform private.modelo_religar_evento(_alvo);')).toBeGreaterThan(-1);
    expect(novas.indexOf('perform private.modelo_religar_evento(_alvo);')).toBeLessThan(novas.indexOf('perform private.modelo_levar_ao_evento(_alvo, _l, true);'));
  });

  it('a ação nova entra pelo prazo, com a conta e a exceção de propagate_new_action', () => {
    const noEvento = corpo('private.modelo_lugar_no_evento');
    // A exceção da marca (outra coluna que não Entrega nem Data de entrega crescente), igual.
    expect(noEvento).toContain(comNomesDoEvento(MARCA));
    // O lugar pelo prazo, igual, sem contar a própria ação quando ela já existe.
    expect(noEvento).toContain(comNomesDoEvento(LUGAR)
      .replace('and a.category_key = _bloco )', 'and a.category_key = _bloco and a.id is distinct from _acao )'));
    // A vaga aberta, igual: a etapa renumerada 10, 20, 30 só onde muda.
    expect(noEvento).toContain(comNomesDoEvento(ABRE_A_VAGA)
      .replace('and x.category_key = _bloco) e) d', 'and x.category_key = _bloco and x.id is distinct from _acao) e) d'));
    // Etapa marcada por outra coluna: a nova no fim, a que já estava fica, a que chega de outra etapa vai para o fim.
    expect(noEvento).toContain('if _outra then if _acao is not null and not _de_fora then select a.sort_order into _atual from calendario.actions a where a.id = _acao; return _atual; end if; select coalesce(max(sort_order), 0) + 10 into _vaga from calendario.actions where event_id = _event_id and category_key = _bloco and id is distinct from _acao;');
    // Na operação, a mesma marca (da operação) e a mesma pergunta "quem vence antes".
    const naOperacao = corpo('private.modelo_lugar_na_operacao');
    expect(naOperacao).toContain(comNomesDoEvento(MARCA).replace('p.event_id = _event_id', 'p.operacao_id = _operacao_id'));
    expect(naOperacao).toContain(trecho(comNomesDoEvento(LUGAR), '), visiveis as (', 'into _vaga;'));
    expect(naOperacao).toContain('coalesce(oa.days_to_delivery, _data - oa.delivery_date) as dias');
    expect(naOperacao).toContain('if _outra and _acao is not null and not _de_fora then');
    // A posição da etapa mora no sort_order: a operação inteira é renumerada.
    expect(naOperacao).toContain('((x.geral + case when x.geral > _antes then 1 else 0 end) * 10)::integer as pos');
  });

  it('a ação que desce traz texto, dias, cadeado e valores padrão do modelo, Pendente, no lugar do prazo', () => {
    const levar = corpo('private.modelo_levar_ao_evento');
    // O modelo é lido uma vez só, e só depois de ver que a linha ainda não está ligada (busca pelo índice).
    expect([...levar.matchAll(/private\.modelo_linhas_do_evento\(/g)]).toHaveLength(1);
    expect(levar.indexOf('and a.modelo_id = _linha) then return null; end if;')).toBeLessThan(
      levar.indexOf('private.modelo_linhas_do_evento('));
    // Sem texto não desce; o evento que já tem a ação ligada não recebe outra.
    expect(levar).toContain("if btrim(_l.texto) = '' then return null; end if;");
    expect(levar).toContain('if exists (select 1 from calendario.actions a where a.event_id = _event_id and a.modelo_id = _linha) then return null; end if;');
    // A que já existe sem ligação deste modelo é ligada em vez de duplicada: pelo texto da linha
    // antiga (outro modelo) ou pelo texto atual; nunca a do buffet nem a de outro dono.
    expect(levar).toContain('and a.user_id = _dono and coalesce(a.is_user_created, false) = false and a.category_key = _l.bloco and (a.modelo_id is null or not (a.modelo_id = any (_linhas))) and (a.what_to_do = _l.texto or coalesce(s.what_to_do, t.what_to_do) = _l.texto)');
    // O evento que já tem a ação (do buffet inclusive) tantas vezes quanto o modelo não recebe outra.
    expect(levar).toContain('and a.category_key = _l.bloco and a.what_to_do = _l.texto) >= _iguais then return null; end if;');
    // A vaga é aberta antes de a ação nascer nela; o gatilho de ligação confia na linha que vem daqui.
    expect(levar).toContain('_pos := private.modelo_lugar_no_evento(_event_id, _l.bloco, _l.dias, null);');
    expect(levar.indexOf('_pos := private.modelo_lugar_no_evento')).toBeLessThan(levar.indexOf('insert into calendario.actions'));
    expect(levar).toContain("perform set_config('regra3.modelo_levando', _linha::text, true); insert into calendario.actions");
    expect(levar).toContain("returning id into _id; perform set_config('regra3.modelo_levando', '', true);");
    expect(levar).toContain("case when _l.dias is null then null else _data - _l.dias end, 'Pendente',");
    expect(levar).toContain("false, coalesce(_l.editable, true), coalesce(_l.hideable, true), coalesce(_l.campos_extras, '{}'::jsonb), case when _existe then _ordem end, _pos, _linha");
    // Etapa nova no evento: as etapas vão para a ordem do modelo.
    expect(levar).toContain('if _alinhar and not _existe then perform private.modelo_alinhar_etapas_evento(_event_id); end if;');
    // Etapa que o buffet ocultou inteira não reaparece (a travada ou obrigatória não se oculta).
    expect(levar).toContain('(_existe and _oculta and coalesce(_l.editable, true) and coalesce(_l.hideable, true))');
    // O evento sugerido não tem hideable nem campos_extras: ocultável e sem valor padrão.
    expect(corpo('private.modelo_linhas_do_evento')).toContain("s.editable, true, '{}'::jsonb");
    const operacao = corpo('private.modelo_levar_a_operacao');
    expect([...operacao.matchAll(/private\.modelo_linhas_da_operacao\(/g)]).toHaveLength(1);
    expect(operacao).toContain('and (oa.what_to_do = _l.texto or coalesce(t.what_to_do, p.what_to_do) = _l.texto)');
    expect(operacao).toContain('and oa.bloco = _l.bloco and oa.what_to_do = _l.texto) >= _iguais then return null; end if;');
    expect(operacao).toContain('_pos := private.modelo_lugar_na_operacao(_operacao_id, _l.bloco, _l.dias, null);');
    expect(operacao).toContain('if _alinhar and not _existe then perform private.modelo_alinhar_etapas_operacao(_operacao_id); end if;');
  });

  it('mudança no modelo: só nos alvos de agora, e cada campo só onde ainda é o valor antigo do modelo', () => {
    const f = corpo('private.modelo_mudar_ligadas');
    // Fora dos alvos e seguindo outro modelo agora: só a ligação sai. O que ainda segue este
    // modelo mas já passou sem nada Pendente não muda em nada, nem a ligação.
    expect(f).toContain("update calendario.actions a set modelo_id = null where a.modelo_id = _linha and not (a.event_id = any (coalesce(_eventos, '{}'::uuid[]))) and not exists (select 1 from private.modelo_linhas_do_evento(a.event_id) l where l.linha = _linha);");
    expect(f).toContain("update calendario.operacao_acoes oa set modelo_id = null where oa.modelo_id = _linha and not (oa.operacao_id = any (coalesce(_operacoes, '{}'::uuid[]))) and not exists (select 1 from private.modelo_linhas_da_operacao(oa.operacao_id) l where l.linha = _linha);");
    for (const [tabela, etapa, chave, lugar, renomear, alinhar] of [
      ['a', 'category_key', 'event_id', 'modelo_lugar_no_evento', 'modelo_renomear_etapa_evento', 'modelo_alinhar_etapas_evento'],
      ['oa', 'bloco', 'operacao_id', 'modelo_lugar_na_operacao', 'modelo_renomear_etapa_operacao', 'modelo_alinhar_etapas_operacao'],
    ] as const) {
      expect(f).toContain(`_mudou := _bloco is distinct from _bloco_antes and _a.${etapa} = _bloco_antes;`);
      expect(f).toContain(`what_to_do = case when ${tabela}.what_to_do = _texto_antes then _texto else ${tabela}.what_to_do end`);
      expect(f).toContain(`days_to_delivery = case when _prazo then _dias else ${tabela}.days_to_delivery end`);
      expect(f).toContain(`delivery_date = case when _prazo then _a.event_date - _dias else ${tabela}.delivery_date end`);
      // Só as ações ligadas nos alvos, do dono, nunca a do buffet; em ordem (sem travar duas mudanças).
      expect(f).toContain(`where ${tabela}.modelo_id = _linha and ${tabela}.${chave} = any (coalesce(_${chave === 'event_id' ? 'eventos' : 'operacoes'}, '{}'::uuid[]))`);
      expect(f).toContain(`and coalesce(${tabela}.is_user_created, false) = false order by ${tabela}.${chave}, ${tabela}.id loop`);
      // O prazo novo leva a ação ao lugar dele na etapa.
      expect(f).toContain(`if _prazo then perform private.${lugar}(_a.${chave}, _etapa, _dias, _a.id, _mudou and not _bloco_inteiro);`);
      // Etapa renomeada inteira: a etapa do evento vai inteira; as etapas se alinham.
      expect(f).toContain(`if _mudou and _bloco_inteiro then perform private.${renomear}(_a.${chave}, _bloco_antes, _bloco); end if;`);
      expect(f).toContain(`if _mudou then perform private.${alinhar}(_a.${chave}); end if;`);
    }
    expect(f).toContain('_prazo := _dias is distinct from _dias_antes and _a.days_to_delivery is not distinct from _dias_antes;');
    expect(f).not.toMatch(/\b(editable|hideable) =/);
    // A linha que estava sem texto e ganhou um desce agora (os três gatilhos).
    for (const nome of ['private.modelo_sugestao_mudou', 'private.modelo_pacote_mudou', 'private.modelo_tipo_mudou']) {
      expect(corpo(nome)).toContain("if btrim(old.what_to_do) <> '' then return new; end if;");
    }
  });

  it('etapa juntada a outra que o evento já tem: as que chegam vão depois, entram pelo prazo, e a marca órfã sai', () => {
    const ev = corpo('private.modelo_renomear_etapa_evento');
    expect(ev).toContain('select count(*) > 0, coalesce(max(a.sort_order), 0) into _existia, _base');
    expect(ev).toContain('set category_key = _para, sort_order = (_base + 10 * x.n)::integer from unnest(_ids) with ordinality as x(id, n)');
    expect(ev).toContain('delete from calendario.ordem_propria p where p.event_id = _event_id and p.bloco = _de;');
    expect(ev).toContain('perform private.modelo_lugar_no_evento(_event_id, _para, _r.dias, _r.id, true);');
    const op = corpo('private.modelo_renomear_etapa_operacao');
    expect(op).toContain('order by case when a.chegou then f.ultima else a.geral end, a.chegou, a.geral');
    expect(op).toContain('delete from calendario.ordem_propria p where p.operacao_id = _operacao_id and p.bloco = _de;');
    expect(op).toContain('perform private.modelo_lugar_na_operacao(_operacao_id, _para, _r.dias, _r.id, true);');
  });

  it('exclusão: sai só a Pendente em que o buffet não mexeu, nos alvos; nas outras só a ligação some', () => {
    const f = corpo('private.modelo_desligar');
    expect(f).toContain("and a.event_id = any (coalesce(_eventos, '{}'::uuid[])) and a.user_id = e.user_id and a.status = 'Pendente' and coalesce(a.is_user_created, false) = false and a.what_to_do = _texto and a.days_to_delivery is not distinct from _dias and coalesce(a.notes, '') = '' and coalesce(a.responsible, '') = '';");
    expect(f).toContain("and oa.operacao_id = any (coalesce(_operacoes, '{}'::uuid[])) and oa.user_id = o.user_id and oa.status = 'Pendente' and coalesce(oa.is_user_created, false) = false and oa.what_to_do = _texto and oa.days_to_delivery is not distinct from _dias and coalesce(oa.notes, '') = '' and oa.responsavel_usuario_id is null;");
    expect(f).toContain('update calendario.actions set modelo_id = null where modelo_id = _linha;');
    expect(f).toContain('update calendario.operacao_acoes set modelo_id = null where modelo_id = _linha;');
    // É o único lugar do modelo que apaga ação. O outro é a etapa apagada pelo admin no calendário
    // dele (propagate_delete_action_category, a de antes com a régua da regra 6).
    const apagam = (t: string) => [...t.matchAll(/delete from calendario\.(actions|operacao_acoes)\b/g)].length;
    expect(apagam(f)).toBe(2);
    expect(apagam(corpo('calendario.propagate_delete_action_category'))).toBe(1);
    expect(apagam(codigo)).toBe(3);
    // Os alvos são os de agora (o evento sugerido ou o tipo que saiu em cascata não tem alvo: só desliga).
    expect(corpo('private.modelo_sugestao_mudou')).toContain(
      "_alvos := array(select x from private.modelo_eventos_da_sugestao(old.suggested_event_id) as x); perform private.modelo_desligar(old.id, old.what_to_do, old.days_to_delivery, _alvos, '{}'::uuid[]);");
    expect(corpo('private.modelo_tipo_mudou')).toContain(
      "_operacoes := array(select x from private.modelo_operacoes_do_tipo(old.tipo_key) as x); perform private.modelo_desligar(old.id, old.what_to_do, old.days_to_delivery, '{}'::uuid[], _operacoes);");
  });

  it('a data do evento sugerido desce só onde ainda é a antiga, e o índice único não quebra o update do admin', () => {
    expect(sql).toContain('uniq_official_event_per_user');
    const f = corpo('private.modelo_data_dos_eventos');
    // A cópia que o buffet fez tem data própria; o evento cuja data o buffet trocou também fica.
    expect(f).toContain('where coalesce(e.is_user_created, false) = false and e.event_date is distinct from _data');
    expect(f).toContain('and ((e.suggested_event_id = _sugestao and (_forcar or e.event_date = _data_antes)) or (e.suggested_event_id is null and e.name = _nome_antes and e.event_date = _data_antes))');
    // O evento que já passou sem nada Pendente fica na data dele, no gatilho e no ajuste.
    expect(f).toContain('and private.modelo_alvo_vivo(e.id, null) order by e.id loop');
    // O buffet que já tem o evento na data nova fica onde está, com aviso, e o resto segue.
    expect(f).toContain('if exists (select 1 from calendario.events o where o.user_id = _e.user_id and o.name = _e.name and o.event_date = _data and o.id <> _e.id and coalesce(o.is_user_created, false) = false) then raise notice');
    expect(f).toContain('exception when unique_violation then _ok := false; raise notice');
    // As entregas das ações com dias andam junto.
    expect(f).toContain('update calendario.actions a set delivery_date = _data - a.days_to_delivery where a.event_id = _e.id and a.days_to_delivery is not null');
    // O gatilho não força; só o ajuste (o Natal de 01/12 para 24/12, pedido do dono) força.
    expect(corpo('private.modelo_data_mudou')).toContain('perform private.modelo_data_dos_eventos(new.id, new.event_date, old.name, old.event_date, false);');
    expect(ajuste).toContain('private.modelo_data_dos_eventos(_r.id, _r.event_date, _r.name, _r.event_date, true)');
  });

  it('duas mudanças no mesmo modelo ao mesmo tempo não travam uma na outra', () => {
    for (const [nome, chave] of [
      ['private.modelo_sugestao_novas', "'modelo|' || _s::text"],
      ['private.modelo_pacote_novas', "'modelo|' || _p.event_category || '|' || _p.event_subcategory"],
      ['private.modelo_tipo_novas', "'modelo|' || _t"],
      ['private.modelo_sugestao_mudou', "'modelo|' || new.suggested_event_id::text"],
      ['private.modelo_pacote_mudou', "'modelo|' || new.event_category || '|' || new.event_subcategory"],
      ['private.modelo_tipo_mudou', "'modelo|' || new.tipo_key"],
      ['private.modelo_data_mudou', "'modelo|' || new.id::text"],
    ] as const) {
      expect(corpo(nome), nome).toContain(`perform pg_advisory_xact_lock(hashtextextended(${chave}, 0));`);
    }
    for (const nome of ['private.modelo_eventos_da_sugestao', 'private.modelo_eventos_do_pacote']) {
      expect(corpo(nome)).toMatch(/order by e\.id; \$fn\$;$/);
    }
  });

  it('as etapas ficam na ordem do modelo, com a conta das etapas da propagação de ordem', () => {
    const ordem = 'row_number() over (order by m.primeira nulls last, d.ordem nulls last, d.nasceu, d.bloco) as pos';
    expect(junto(tirarComentarios(funcao(ordenacao, 'private.ordem_aplicar_modelo_evento')))).toContain(ordem);
    const f = corpo('private.modelo_alinhar_etapas_evento');
    expect(f).toContain(ordem);
    // Só o número da etapa: dentro dela a ordem fica (a de entrega).
    expect(f).not.toMatch(/sort_order =/);
    // Na operação, etapa por etapa sem desmontar a ordem de dentro.
    expect(corpo('private.modelo_alinhar_etapas_operacao')).toContain(
      'select a.id, (row_number() over (order by o.pos, a.geral) * 10)::integer as pos');
  });

  it('o ajuste único: liga pela k-ésima cópia, religa as linhas antigas pela posição, troca o valor antigo do admin, acerta a data, insere só o que nasceu depois e não apaga nada', () => {
    // Texto repetido: a k-ésima cópia do evento (na ordem da tela) com a k-ésima do modelo.
    expect(ajuste).toContain('row_number() over (partition by e.id, l.bloco, l.texto order by l.ord) as k');
    expect(ajuste).toContain('row_number() over (partition by a.event_id, a.category_key, a.what_to_do order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id) as k');
    expect(ajuste).toContain('join modelo m on m.alvo = x.alvo and m.bloco = x.bloco and m.texto = x.texto and m.k = x.k');
    // Nunca a ação do buffet nem a de outro dono.
    expect(ajuste).toContain('where coalesce(a.is_user_created, false) = false and a.user_id = e.user_id');
    // 7.1b: só as linhas que já existiam quando o evento recebeu as ações do método, e só com a
    // mesma contagem na etapa (k-ésima linha com a k-ésima ação). Ali só a ligação.
    expect(ajuste).toContain('where l.criada <= d.limite');
    expect(ajuste).toContain('update calendario.actions a set modelo_id = l.linha from acoes_soltas x join linhas_soltas l on l.alvo = x.alvo and l.bloco = x.bloco and l.k = x.k and l.n = x.n where a.id = x.id;');
    expect(ajuste).toContain('update calendario.operacao_acoes oa set modelo_id = l.linha from acoes_soltas x join linhas_soltas l on l.alvo = x.alvo and l.bloco = x.bloco and l.k = x.k and l.n = x.n where oa.id = x.id;');
    expect(ajuste).not.toContain('atualiza');
    // Na ordem: ligar, religar, o valor antigo do admin, a data (para a entrega das novas sair
    // pela data certa), inserir, alinhar.
    const liga = ajuste.indexOf('set modelo_id = m.linha');
    const religa = ajuste.indexOf('set modelo_id = l.linha');
    const valorAntigo = ajuste.indexOf('prazo_antigo as (');
    const data = ajuste.indexOf('private.modelo_data_dos_eventos(_r.id');
    const insere = ajuste.indexOf('private.modelo_levar_ao_evento(_r.id, _l.linha, false)');
    const alinha = ajuste.indexOf('perform private.modelo_alinhar_etapas_evento(_r.id);');
    expect(liga).toBeGreaterThan(-1);
    expect(liga).toBeLessThan(religa);
    expect(religa).toBeLessThan(valorAntigo);
    expect(valorAntigo).toBeLessThan(data);
    expect(data).toBeLessThan(insere);
    expect(insere).toBeLessThan(alinha);
    // 7.3 e 7.4: só entra o que nasceu no modelo depois (a régua é a primeira ação do método, ou o evento).
    expect([...ajuste.matchAll(/and l\.criada > _r\.desde/g)]).toHaveLength(2);
    expect(ajuste).toContain('coalesce((select min(a.created_at) from calendario.actions a where a.event_id = e.id and a.user_id = e.user_id and coalesce(a.is_user_created, false) = false), e.created_at) as desde');
    // O que entrou fica marcado na foto para o ROLLBACK.
    expect(ajuste).toContain("insert into private.modelo_antes_20261006 (tabela, id, inserida) values ('actions', _id, true)");
    expect(ajuste).toContain("insert into private.modelo_antes_20261006 (tabela, id, inserida) values ('operacao_acoes', _id, true)");
    // Nada que já existe é apagado.
    expect(ajuste).not.toMatch(/\bdelete\b/);
    // Os gatilhos nascem depois do ajuste.
    expect(codigo.indexOf('create trigger')).toBeGreaterThan(codigo.indexOf('end; $$;'));
  });

  it('o valor antigo do admin: a ligada e Pendente com o prazo ou o texto de dois ou mais buffets recebe o do modelo', () => {
    for (const [tabela, dono, linhas, lugar, vivo] of [
      ['a', 'e.user_id', 'modelo_linhas_do_evento', 'modelo_lugar_no_evento', 'private.modelo_alvo_vivo(g.alvo, null)'],
      ['oa', 'o.user_id', 'modelo_linhas_da_operacao', 'modelo_lugar_na_operacao', 'private.modelo_alvo_vivo(null, g.alvo)'],
    ] as const) {
      // Só as ligadas do dono, nunca a do buffet.
      expect(ajuste).toContain(`${dono} as dono`);
      expect(ajuste).toContain(`where ${tabela}.modelo_id is not null and ${tabela}.user_id = ${dono} and coalesce(${tabela}.is_user_created, false) = false`);
      expect(ajuste).toContain(`cross join lateral private.${linhas}(x.alvo) l`);
      // "Valor antigo do admin": o mesmo valor, na mesma linha do modelo, em dois ou mais buffets
      // (contados pelo dono do evento ou da operação, não pelo evento). Cada campo sozinho.
      expect(ajuste).toContain('prazo_antigo as ( select d.linha, d.days_to_delivery from donos d group by d.linha, d.days_to_delivery having count(distinct d.dono) >= 2 )');
      expect(ajuste).toContain('texto_antigo as ( select d.linha, d.what_to_do from donos d group by d.linha, d.what_to_do having count(distinct d.dono) >= 2 )');
      expect(ajuste).toContain('(g.what_to_do is distinct from l.texto and exists (select 1 from texto_antigo t where t.linha = g.linha and t.what_to_do = g.what_to_do)) as muda_texto');
      expect(ajuste).toContain('(g.days_to_delivery is distinct from l.dias and exists (select 1 from prazo_antigo p where p.linha = g.linha and p.days_to_delivery is not distinct from g.days_to_delivery)) as muda_prazo');
      // Só a Pendente, só onde ainda segue o modelo.
      expect(ajuste).toContain(`where g.status = 'Pendente' and ${vivo} )`);
      // A entrega é recalculada pela data e a ação vai para o lugar do prazo novo.
      expect(ajuste).toContain(`what_to_do = case when _r.muda_texto then _r.texto else ${tabela}.what_to_do end`);
      expect(ajuste).toContain(`days_to_delivery = case when _r.muda_prazo then _r.dias else ${tabela}.days_to_delivery end`);
      expect(ajuste).toContain(`delivery_date = case when _r.muda_prazo then ${dono.split('.')[0]}.event_date - _r.dias else ${tabela}.delivery_date end`);
      expect(ajuste).toContain(`perform private.${lugar}(_r.alvo, _r.bloco, _r.dias, _r.id, false);`);
    }
    // A contagem junta as duas tabelas (a linha do pacote seguida pelo evento de um buffet e pela
    // operação de outro chega a dois donos) e lê o valor da foto, o de antes do ajuste: o laço dos
    // eventos troca valores antes do laço das operações e a conta não pode mudar por isso.
    const donos = "donos as ( select a.modelo_id as linha, e.user_id as dono, b.what_to_do, b.days_to_delivery from calendario.actions a join calendario.events e on e.id = a.event_id join private.modelo_antes_20261006 b on b.tabela = 'actions' and b.id = a.id and not b.inserida where a.modelo_id is not null and a.user_id = e.user_id and coalesce(a.is_user_created, false) = false union all select oa.modelo_id, o.user_id, b.what_to_do, b.days_to_delivery from calendario.operacao_acoes oa join calendario.operacoes o on o.id = oa.operacao_id join private.modelo_antes_20261006 b on b.tabela = 'operacao_acoes' and b.id = oa.id and not b.inserida where oa.modelo_id is not null and oa.user_id = o.user_id and coalesce(oa.is_user_created, false) = false )";
    expect(ajuste.split(donos).length - 1).toBe(2);
    expect(ajuste).not.toMatch(/from ligadas g group by/);
    // A foto (tirada antes de tudo) guarda o texto, o prazo e a entrega antigos; o ROLLBACK devolve.
    expect(desfaz).toContain('what_to_do = b.what_to_do, days_to_delivery = b.days_to_delivery');
  });

  it('o que já passou sem nada Pendente fica como está: uma função só, usada por todas as listas de alvos', () => {
    const vivo = corpo('private.modelo_alvo_vivo');
    // Hoje no dia de Brasília; sem data conta como futuro; o passado segue só com uma Pendente.
    for (const [t, tabela, filho, chave] of [
      ['e', 'events', 'actions a', 'a.event_id = e.id'],
      ['o', 'operacoes', 'operacao_acoes oa', 'oa.operacao_id = o.id'],
    ] as const) {
      expect(vivo).toContain(
        `select ${t}.event_date is null or ${t}.event_date >= (now() at time zone 'America/Sao_Paulo')::date or exists (select 1 from calendario.${filho} where ${chave} and ${filho.split(' ')[1]}.status = 'Pendente') from calendario.${tabela} ${t}`);
    }
    expect(vivo).toContain('language sql stable security definer');
    // Todas as listas de alvos passam por ela.
    expect(corpo('private.modelo_eventos_da_sugestao')).toContain('and private.modelo_alvo_vivo(e.id, null) order by e.id;');
    expect(corpo('private.modelo_eventos_do_pacote')).toContain('and private.modelo_alvo_vivo(e.id, null) order by e.id;');
    expect(corpo('private.modelo_operacoes_do_pacote')).toContain('and private.modelo_alvo_vivo(null, o.id) order by o.id;');
    expect(corpo('private.modelo_operacoes_do_tipo')).toContain('and private.modelo_alvo_vivo(null, o.id) order by o.id;');
    expect(corpo('private.modelo_data_dos_eventos')).toContain('and private.modelo_alvo_vivo(e.id, null)');
    // No ajuste: o valor antigo (eventos e operações), as ações novas e as etapas (7.3 e 7.4).
    expect([...ajuste.matchAll(/private\.modelo_alvo_vivo\(/g)].length).toBeGreaterThanOrEqual(6);
    expect(ajuste).toContain('and private.modelo_alvo_vivo(e.id, null) order by e.created_at, e.id loop');
    expect(ajuste).toContain('where private.modelo_alvo_vivo(null, o.id) order by o.created_at, o.id loop');
    // O que ficou de fora sai no aviso: só o que seguiria um modelo (a operação de tipo sem
    // ações padrão nunca seguiria nenhum e não entra na conta).
    expect(ajuste).toContain('and not private.modelo_alvo_vivo(e.id, null);');
    expect(ajuste).toContain('where exists (select 1 from private.modelo_linhas_da_operacao(o.id)) and not private.modelo_alvo_vivo(null, o.id);');
    // Os gatilhos usam só as listas: nenhum lê eventos ou operações por conta própria para mudar conteúdo.
    for (const nome of ['private.modelo_sugestao_novas', 'private.modelo_pacote_novas', 'private.modelo_tipo_novas',
      'private.modelo_sugestao_mudou', 'private.modelo_pacote_mudou', 'private.modelo_tipo_mudou']) {
      expect(corpo(nome), nome).toMatch(/private\.modelo_(eventos|operacoes)_d[ao]_/);
      expect(corpo(nome), nome).not.toMatch(/from calendario\.(events|operacoes)\b/);
    }
  });

  it('o cabeçalho traz as decisões do dono de 07/10/2026, sem nada "a confirmar"', () => {
    expect(sql).not.toMatch(/a confirmar/i);
    expect(sql).toContain('Decisão do dono de 07/10/2026.');
    expect(sql).toContain('("sim, se tiver pendente", 07/10/2026)');
  });

  it('a foto de antes fica em private, fechada, com texto e prazo, e só com o que o ajuste mudou', () => {
    expect(codigo).toContain('create table if not exists private.modelo_antes_20261006 (');
    expect(codigo).toContain('what_to_do text, days_to_delivery integer,');
    expect(codigo).toContain('alter table private.modelo_antes_20261006 enable row level security;');
    expect(codigo).toContain('revoke all on private.modelo_antes_20261006 from public, anon, authenticated, service_role;');
    // Tirada antes de tudo: antes da coluna nova e do ajuste.
    expect(codigo.indexOf('insert into private.modelo_antes_20261006 (tabela, id, sort_order, category_order, delivery_date, what_to_do, days_to_delivery)'))
      .toBeLessThan(codigo.indexOf('add column if not exists modelo_id'));
    expect(codigo).toContain('on conflict (tabela, id) do nothing;');
    // Depois do ajuste sai da foto o que não mudou (o inserido fica).
    expect(codigo).toContain("where b.tabela = 'actions' and not b.inserida and a.id = b.id and a.sort_order is not distinct from b.sort_order");
    expect(codigo).toContain('and a.what_to_do is not distinct from b.what_to_do and a.days_to_delivery is not distinct from b.days_to_delivery;');
    expect(codigo).toContain("where b.tabela = 'events' and e.id = b.id and e.event_date is not distinct from b.event_date;");
  });

  it('recarrega o esquema e segue as regras de escrita', () => {
    expect(codigo).toMatch(/notify pgrst, 'reload schema';$/);
    for (const texto of [sql, rollback]) {
      for (const t of TRAVESSOES) expect(texto).not.toContain(t);
    }
  });
});

describe('ROLLBACK-20261006220000: desfaz tudo na ordem certa', () => {
  it('derruba cada gatilho, cada função e a coluna', () => {
    for (const g of GATILHOS) {
      expect(desfaz, g.nome).toContain(`drop trigger if exists ${g.nome} on ${g.tabela};`);
    }
    for (const [nome, assinatura] of FUNCOES) {
      expect(desfaz, nome).toContain(`drop function if exists ${nome}(${assinatura});`);
    }
    expect(desfaz).toContain('alter table calendario.actions drop column if exists modelo_id;');
    expect(desfaz).toContain('alter table calendario.operacao_acoes drop column if exists modelo_id;');
    expect(desfaz).toContain('drop table if exists private.modelo_antes_20261006;');
    expect(desfaz).toMatch(/notify pgrst, 'reload schema';$/);
  });

  it('devolve cada função redefinida igual à de antes, antes de derrubar modelo_alvo_vivo e modelo_do_evento', () => {
    const original = junto(tirarComentarios(funcao(ordenacao, 'private.ordem_propagar_pacote')));
    expect(junto(tirarComentarios(funcao(rollback, 'private.ordem_propagar_pacote')))).toBe(original);
    for (const r of REDEFINIDAS) {
      const devolvida = junto(tirarComentarios(funcao(rollback, r.nome)));
      expect(devolvida, r.nome).toBe(deAntes(r.origem, r.nome));
      expect(devolvida, r.nome).not.toContain('modelo_alvo_vivo');
      // Só volta se ainda é a desta migração (o rollback mais velho rodado antes já a devolveu ou derrubou).
      expect(desfaz, r.nome).toContain(
        `if coalesce(pg_get_functiondef(to_regprocedure('${r.nome}(${r.assinatura})')) like '%modelo_alvo_vivo%', false) then execute $sql$ create or replace function ${r.nome}(`);
      if (r.rpc) {
        expect(desfaz, r.nome).toContain(`execute 'revoke execute on function ${r.nome}(${r.assinatura}) from public, anon';`);
        expect(desfaz, r.nome).toContain(`execute 'grant execute on function ${r.nome}(${r.assinatura}) to authenticated, service_role';`);
      } else {
        expect(desfaz, r.nome).toContain(`execute 'revoke execute on function ${r.nome}(${r.assinatura}) from public, anon, authenticated';`);
      }
      expect(desfaz.indexOf(`create or replace function ${r.nome}(`), r.nome).toBeLessThan(
        desfaz.indexOf('drop function if exists private.modelo_alvo_vivo(uuid, uuid);'));
      expect(desfaz.indexOf(`create or replace function ${r.nome}(`), r.nome).toBeLessThan(
        desfaz.indexOf('drop function if exists private.modelo_do_evento(uuid);'));
    }
  });

  it('gatilhos primeiro, depois os dados pela foto, depois a foto, as funções e a coluna', () => {
    const ultimoGatilho = desfaz.lastIndexOf('drop trigger');
    const dados = desfaz.indexOf('do $$');
    const foto = desfaz.indexOf('drop table if exists private.modelo_antes_20261006;');
    const funcoes = desfaz.indexOf('drop function if exists private.modelo_');
    const coluna = desfaz.indexOf('drop column');
    expect(ultimoGatilho).toBeLessThan(dados);
    expect(dados).toBeLessThan(foto);
    expect(foto).toBeLessThan(funcoes);
    expect(funcoes).toBeLessThan(coluna);
  });

  it('apaga só o que o ajuste inseriu e ninguém começou, e devolve datas, entregas, texto, prazo e números', () => {
    const bloco = trecho(desfaz, 'do $$', 'end; $$;');
    expect(bloco).toContain("if to_regclass('private.modelo_antes_20261006') is null then");
    expect(bloco).toContain("where b.tabela = 'actions' and b.inserida and a.id = b.id and a.status = 'Pendente';");
    expect(bloco).toContain("where b.tabela = 'operacao_acoes' and b.inserida and oa.id = b.id and oa.status = 'Pendente';");
    expect([...bloco.matchAll(/\bdelete from calendario\.\w+/g)]).toHaveLength(2);
    // A data volta evento por evento, sem quebrar no índice único.
    expect(bloco).toContain('update calendario.events set event_date = _r.antes where id = _r.id;');
    expect(bloco).toContain('exception when unique_violation then');
    // A entrega das ações do evento que não estão na foto segue a data devolvida.
    expect(bloco).toContain("set delivery_date = _r.antes - a.days_to_delivery where a.event_id = _r.id and a.days_to_delivery is not null and a.delivery_date is distinct from _r.antes - a.days_to_delivery and not exists (select 1 from private.modelo_antes_20261006 b where b.tabela = 'actions' and not b.inserida and b.id = a.id);");
    // Ordem, entrega, texto e prazo das que já existiam.
    expect(bloco).toContain('set sort_order = b.sort_order, category_order = b.category_order, delivery_date = b.delivery_date, what_to_do = b.what_to_do, days_to_delivery = b.days_to_delivery');
    expect(bloco).toContain('set sort_order = b.sort_order, delivery_date = b.delivery_date, what_to_do = b.what_to_do, days_to_delivery = b.days_to_delivery');
  });

  it('cabeçalho no estilo dos vizinhos', () => {
    expect(rollback).toMatch(/APAGA DADOS/);
    expect(rollback).toMatch(/ORDEM COM O SITE/);
    expect(rollback).toMatch(/NÃO DEVOLVE/);
    expect(rollback).toMatch(/rode ESTE primeiro/);
  });
});
