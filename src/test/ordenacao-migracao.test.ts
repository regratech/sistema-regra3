// A migração 20261006120000 (pedido do dono, 06/10/2026): ordenação em todas
// as tabelas. Conferido no texto do SQL, sem banco (a migração não é aplicada
// por esta frente).
//
// O que mais importa: o buffet ordena a etapa dele e, a partir daí, a ordem do
// admin não desce mais para aquela etapa (a marca em ordem_propria é olhada em
// TODA porta por onde a ordem do admin desce); só as RPCs escrevem nas duas
// tabelas novas; anon não executa nada; as RPCs de modelo são só do admin; e o
// ROLLBACK devolve propagate_action_order exatamente como era.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261006120000_ordenacao_tabelas.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261006120000_ordenacao_tabelas.sql');
const original = ler('supabase/migrations/20260915220000_ordem_das_acoes.sql');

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

const TRAVESSOES = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];

/** RPC pública: assinatura (para revoke/grant) e se é só do admin. */
const RPCS: Array<{ nome: string; assinatura: string; soAdmin: boolean }> = [
  { nome: 'ordenar_bloco_evento', assinatura: 'uuid, text, uuid[], text, text', soAdmin: false },
  { nome: 'ordenar_bloco_operacao', assinatura: 'uuid, text, uuid[], text, text', soAdmin: false },
  { nome: 'voltar_ordem_padrao_evento', assinatura: 'uuid, text', soAdmin: false },
  { nome: 'voltar_ordem_padrao_operacao', assinatura: 'uuid, text', soAdmin: false },
  { nome: 'propagar_ordem_sugestao', assinatura: 'uuid', soAdmin: true },
  { nome: 'propagar_ordem_pacote', assinatura: 'text, text', soAdmin: true },
  { nome: 'propagar_ordem_tipo_operacao', assinatura: 'text', soAdmin: true },
  { nome: 'propagate_action_order', assinatura: 'text, date, text, jsonb', soAdmin: true },
  { nome: 'salvar_ordem_tabela', assinatura: 'text, text, boolean, boolean', soAdmin: false },
  { nome: 'limpar_ordem_tabela', assinatura: 'text', soAdmin: false },
];

const INTERNAS: Array<{ nome: string; assinatura: string }> = [
  { nome: 'ordem_pode_ordenar', assinatura: 'uuid' },
  { nome: 'ordem_modelo_do_evento', assinatura: 'uuid' },
  { nome: 'ordem_modelo_da_operacao', assinatura: 'uuid' },
  { nome: 'ordem_encaixar_bloco_evento', assinatura: 'uuid, text, text[]' },
  { nome: 'ordem_aplicar_modelo_evento', assinatura: 'uuid, jsonb, boolean' },
  { nome: 'ordem_aplicar_modelo_operacao', assinatura: 'uuid, jsonb' },
  // As contas das três propagações, sem checagem de admin: as RPCs públicas
  // conferem o admin e chamam estas.
  { nome: 'ordem_propagar_sugestao', assinatura: 'uuid' },
  { nome: 'ordem_propagar_pacote', assinatura: 'text, text' },
  { nome: 'ordem_propagar_tipo_operacao', assinatura: 'text' },
  // O ajuste único da seção 7: ordem de entrega pelos prazos do próprio
  // evento ou operação, sem mexer na posição das etapas.
  { nome: 'ordem_entrega_bloco_evento', assinatura: 'uuid, text' },
  { nome: 'ordem_entrega_operacao', assinatura: 'uuid' },
];

/** RPC de modelo pública e a interna que faz a conta, com os argumentos. */
const PROPAGACOES: Array<{ publica: string; interna: string; chamada: string }> = [
  { publica: 'propagar_ordem_sugestao', interna: 'ordem_propagar_sugestao', chamada: 'return private.ordem_propagar_sugestao(_sugestao_id);' },
  { publica: 'propagar_ordem_pacote', interna: 'ordem_propagar_pacote', chamada: 'return private.ordem_propagar_pacote(_categoria, _subcategoria);' },
  { publica: 'propagar_ordem_tipo_operacao', interna: 'ordem_propagar_tipo_operacao', chamada: 'return private.ordem_propagar_tipo_operacao(_tipo);' },
];

const BACKUP = 'private.ordem_antes_da_entrega_20261006';

/** As cinco tabelas com ordem gravada: a foto de antes e o ROLLBACK cobrem todas. */
const COM_ORDEM: Array<{ tabela: string; apelido: string; categoria: boolean }> = [
  { tabela: 'action_templates', apelido: 't', categoria: false },
  { tabela: 'suggested_event_actions', apelido: 's', categoria: false },
  { tabela: 'operacao_templates', apelido: 'o', categoria: false },
  { tabela: 'actions', apelido: 'a', categoria: true },
  { tabela: 'operacao_acoes', apelido: 'oa', categoria: false },
];

/** Os três modelos: a tabela, o que separa um modelo do outro e a coluna da etapa. */
const MODELOS: Array<{ tabela: string; apelido: string; modelo: string; etapa: string }> = [
  { tabela: 'action_templates', apelido: 't', modelo: 'event_category, event_subcategory', etapa: 'category_key' },
  { tabela: 'suggested_event_actions', apelido: 's', modelo: 'suggested_event_id', etapa: 'category_key' },
  { tabela: 'operacao_templates', apelido: 'o', modelo: 'tipo_key', etapa: 'bloco' },
];

/** O comando inteiro (até o ponto e vírgula) que começa no trecho dado, ou '' se não houver. */
function comando(texto: string, comeco: string, desde = 0): string {
  const i = texto.indexOf(comeco, desde);
  if (i < 0) return '';
  return texto.slice(i, texto.indexOf(';', i) + 1);
}

/** O update que renumera um modelo, do "with etapa" até o ponto e vírgula. */
function renumeracao(texto: string, tabela: string, apelido: string): string {
  const fim = texto.indexOf(`\nupdate calendario.${tabela} ${apelido}\n   set sort_order = n.pos`);
  if (fim < 0) throw new Error(`renumeração de ${tabela} não encontrada`);
  const inicio = texto.lastIndexOf('with etapa as (', fim);
  return texto.slice(inicio, texto.indexOf(';', fim) + 1);
}

const semComentario = tirarComentarios(sql);

describe('a migração da ordenação em todas as tabelas', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão e recarregando o PostgREST no fim', () => {
    for (const texto of [sql, rollback]) {
      for (const t of TRAVESSOES) expect(texto).not.toContain(t);
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava).toBeGreaterThan(-1);
      expect(trava).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do|comment) /m));
      const i = texto.lastIndexOf("notify pgrst, 'reload schema';");
      expect(i).toBeGreaterThan(-1);
      expect(texto.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
    }
  });

  it('ordem_propria: um alvo só (evento ou operação), uma marca por etapa e cascata com o evento e a operação', () => {
    const t = junto(semComentario.slice(semComentario.indexOf('create table if not exists calendario.ordem_propria')));
    expect(t).toContain('user_id uuid not null');
    expect(t).toContain('event_id uuid references calendario.events(id) on delete cascade');
    expect(t).toContain('operacao_id uuid references calendario.operacoes(id) on delete cascade');
    expect(t).toContain('bloco text not null check (length(bloco) <= 200)');
    expect(t).toContain('coluna text check (length(coluna) <= 80)');
    expect(t).toContain("direcao text check (direcao in ('asc', 'desc'))");
    expect(t).toContain('check ((event_id is null) <> (operacao_id is null))');
    expect(junto(semComentario)).toContain(
      'create unique index if not exists uq_ordem_propria_evento on calendario.ordem_propria (event_id, bloco) where event_id is not null;');
    expect(junto(semComentario)).toContain(
      'create unique index if not exists uq_ordem_propria_operacao on calendario.ordem_propria (operacao_id, bloco) where operacao_id is not null;');
  });

  it('ordem_tabelas: user_id nulo é o padrão, um por tabela; um por pessoa e tabela; "asc" entre aspas', () => {
    const t = junto(semComentario.slice(semComentario.indexOf('create table if not exists calendario.ordem_tabelas')));
    expect(t).toContain('user_id uuid references auth.users(id) on delete cascade');
    expect(t).toContain('tabela text not null check (length(tabela) between 1 and 80)');
    expect(t).toContain('coluna text not null check (length(coluna) between 1 and 80)');
    expect(t).toContain('"asc" boolean not null default true');
    expect(junto(semComentario)).toContain(
      'create unique index if not exists uq_ordem_tabelas_padrao on calendario.ordem_tabelas (tabela) where user_id is null;');
    expect(junto(semComentario)).toContain(
      'create unique index if not exists uq_ordem_tabelas_usuario on calendario.ordem_tabelas (user_id, tabela) where user_id is not null;');
    // Sem aspas o "asc" é palavra reservada e a migração nem roda.
    expect(semComentario).not.toMatch(/[^"_]\basc\b\s+boolean/);
    expect(semComentario).not.toMatch(/,\s*asc\)/);
  });

  it('as duas tabelas: RLS ligado, só leitura para authenticated, nada para anon, e só as RPCs escrevem', () => {
    const s = junto(semComentario);
    for (const tabela of ['ordem_propria', 'ordem_tabelas']) {
      expect(s).toContain(`alter table calendario.${tabela} enable row level security;`);
      expect(s).toContain(`revoke all on calendario.${tabela} from public, anon, authenticated, service_role;`);
      expect(s).toContain(`grant select on calendario.${tabela} to authenticated, service_role;`);
      expect(s).not.toMatch(new RegExp(`grant (insert|update|delete|all)[^;]* on calendario\\.${tabela}\\b`));
      const politicas = [...s.matchAll(new RegExp(`create policy \\w+ on calendario\\.${tabela} for (\\w+)`, 'g'))];
      expect(politicas.map((p) => p[1])).toEqual(['select']);
    }
    // Quem lê a marca: o dono, a equipe dele e o admin.
    expect(s).toContain(
      "using ( user_id = (select auth.uid()) or user_id = (select calendario.meu_dono_id()) "
      + "or (select calendario.has_role((select auth.uid()), 'admin'::calendario.app_role)) );");
    // A ordem das tabelas: a minha e o padrão, nunca a dos outros.
    expect(s).toContain('using (user_id = (select auth.uid()) or user_id is null);');
  });

  it('toda RPC pública é security definer com search_path, fecha anon e abre para authenticated', () => {
    const s = junto(semComentario);
    for (const { nome, assinatura } of RPCS) {
      const corpo = junto(funcao(sql, `calendario.${nome}`));
      expect(corpo).toContain('security definer');
      expect(corpo).toMatch(/set search_path (= calendario, public|to 'calendario', 'public')/);
      expect(s).toContain(`revoke execute on function calendario.${nome}(${assinatura}) from public, anon;`);
      expect(s).toContain(`grant execute on function calendario.${nome}(${assinatura}) to authenticated, service_role;`);
    }
  });

  it('as funções internas moram em private, são security definer e ninguém de fora executa', () => {
    const s = junto(semComentario);
    for (const { nome, assinatura } of INTERNAS) {
      const corpo = junto(funcao(sql, `private.${nome}`));
      expect(corpo).toContain('security definer');
      expect(corpo).toContain('set search_path = calendario, public');
      expect(s).toContain(`revoke execute on function private.${nome}(${assinatura}) from public, anon, authenticated;`);
      expect(s).not.toMatch(new RegExp(`grant execute on function private\\.${nome}\\(`));
    }
  });

  it('as RPCs de modelo são só do admin: has_role antes de qualquer coisa', () => {
    for (const { nome } of RPCS.filter((r) => r.soAdmin)) {
      const corpo = tirarComentarios(funcao(sql, `calendario.${nome}`));
      const depoisDoBegin = corpo.slice(corpo.indexOf('\nbegin'));
      const trava = depoisDoBegin.search(/if not calendario\.has_role\(auth\.uid\(\), ?'admin'/);
      expect(trava).toBeGreaterThan(-1);
      // Nada é lido nem gravado antes da trava.
      expect(depoisDoBegin.slice(0, trava)).not.toMatch(/\b(select|update|insert|delete|perform)\b/);
    }
  });

  it('quem pode ordenar um calendário: o dono, o admin_equipe dele e o admin (leitura e editor não)', () => {
    const pode = junto(tirarComentarios(funcao(sql, 'private.ordem_pode_ordenar')));
    expect(pode).toContain('_dono = auth.uid()');
    expect(pode).toContain("(_dono = calendario.meu_dono_id() and calendario.meu_papel() = 'admin_equipe')");
    expect(pode).toContain("calendario.has_role(auth.uid(), 'admin'::calendario.app_role)");
    expect(pode).toMatch(/coalesce\(.*, false\)/);
    for (const nome of ['ordenar_bloco_evento', 'ordenar_bloco_operacao', 'voltar_ordem_padrao_evento', 'voltar_ordem_padrao_operacao']) {
      expect(tirarComentarios(funcao(sql, `calendario.${nome}`))).toMatch(/if not private\.ordem_pode_ordenar\(_\w+\.?\w*\) then\s+raise exception/);
    }
  });

  it('ordenar etapa do evento: confere os ids, publica sem marca quando é o admin no calendário dele, marca nos outros casos', () => {
    const corpo = tirarComentarios(funcao(sql, 'calendario.ordenar_bloco_evento'));
    const j = junto(corpo);
    expect(j).toContain('a.id = u.id and a.event_id = _event_id and a.category_key = _bloco');
    expect(j).toContain("raise exception 'Uma das ações não é desta etapa'");
    // As que não vieram em _ids vão para o fim, na ordem atual.
    expect(j).toContain('row_number() over (order by (pedida is null), pedida, vaga) * 10');
    // Publicando: admin E dono do evento.
    const publicando = j.indexOf("if calendario.has_role(auth.uid(), 'admin'::calendario.app_role) and _e.user_id = auth.uid() then");
    const senao = j.indexOf(' else insert into calendario.ordem_propria', publicando);
    expect(publicando).toBeGreaterThan(-1);
    expect(senao).toBeGreaterThan(publicando);
    const ramoPublicar = j.slice(publicando, senao);
    expect(ramoPublicar).not.toContain('insert into calendario.ordem_propria');
    expect(ramoPublicar).toContain('e.name = _e.name and e.event_date = _e.event_date and e.id <> _e.id');
    expect(ramoPublicar).toContain('not exists (select 1 from calendario.ordem_propria p where p.event_id = e.id and p.bloco = _bloco)');
    expect(ramoPublicar).toContain('perform private.ordem_encaixar_bloco_evento(_alvo, _bloco, _textos)');
    // A marca leva a coluna e a direção do cabeçalho (nulas no arrastar).
    expect(j).toContain('values (_e.user_id, _event_id, _bloco, _coluna, _direcao) on conflict (event_id, bloco) where event_id is not null do update set coluna = excluded.coluna, direcao = excluded.direcao');
  });

  it('ordenar etapa da operação: reaproveita os números da etapa e sempre marca', () => {
    const j = junto(tirarComentarios(funcao(sql, 'calendario.ordenar_bloco_operacao')));
    expect(j).toContain('oa.id = u.id and oa.operacao_id = _operacao_id and oa.bloco = _bloco');
    expect(j).toContain('case when _repetido then _menor + (vaga - 1)::integer else sort_order end as numero');
    expect(j).toContain('join numeros nu on nu.n = nv.n');
    expect(j).toContain('on conflict (operacao_id, bloco) where operacao_id is not null do update set coluna = excluded.coluna, direcao = excluded.direcao');
    expect(j).not.toContain('has_role');
  });

  it('a marca é respeitada em toda porta por onde a ordem do admin desce', () => {
    // O encaixe em si não olha a marca: quem chama decide.
    expect(funcao(sql, 'private.ordem_encaixar_bloco_evento')).not.toContain('ordem_propria');

    const aplicarEvento = junto(tirarComentarios(funcao(sql, 'private.ordem_aplicar_modelo_evento')));
    expect(aplicarEvento).toContain('not exists (select 1 from calendario.ordem_propria p where p.event_id = _event_id and p.bloco = a.category_key)');

    const aplicarOperacao = junto(tirarComentarios(funcao(sql, 'private.ordem_aplicar_modelo_operacao')));
    expect(aplicarOperacao).toContain('exists (select 1 from calendario.ordem_propria p where p.operacao_id = _operacao_id and p.bloco = oa.bloco) as marcada');
    expect(aplicarOperacao).toContain('(not a.marcada and not a.da_casa');

    const pao = junto(tirarComentarios(funcao(sql, 'calendario.propagate_action_order')));
    expect(pao).toContain('not exists (select 1 from calendario.ordem_propria p where p.event_id = e.id and p.bloco = _category_key)');
    expect(pao).toContain('perform private.ordem_encaixar_bloco_evento(_alvo, _category_key, _textos)');
    expect(pao).not.toMatch(/update calendario\.actions/);

    // As propagações dos modelos (a conta mora na interna) passam pelas
    // funções que olham a marca.
    expect(funcao(sql, 'private.ordem_propagar_sugestao')).toContain('perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);');
    const pacote = funcao(sql, 'private.ordem_propagar_pacote');
    expect(pacote).toContain('perform private.ordem_aplicar_modelo_evento(_alvo, _modelo, true);');
    expect(pacote).toContain('perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);');
    const tipo = funcao(sql, 'private.ordem_propagar_tipo_operacao');
    expect(tipo).toContain('perform private.ordem_aplicar_modelo_operacao(_alvo, _modelo);');
    expect(junto(tipo)).toContain('if _t.pacote_subcategoria is not null then return 0; end if;');
    for (const { publica, interna } of PROPAGACOES) {
      expect(funcao(sql, `private.${interna}`)).not.toMatch(/update calendario\.(actions|operacao_acoes)/);
      expect(funcao(sql, `calendario.${publica}`)).not.toMatch(/update calendario\.(actions|operacao_acoes)/);
    }
  });

  it('as RPCs públicas de modelo só conferem o admin e chamam a interna; a interna não confere', () => {
    for (const { publica, interna, chamada } of PROPAGACOES) {
      const pub = junto(tirarComentarios(funcao(sql, `calendario.${publica}`)));
      // Primeiro a trava, depois a interna: a conta nunca roda sem o admin.
      const trava = pub.indexOf("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then raise exception 'Só o administrador propaga a ordem dos modelos'");
      const chama = pub.indexOf(chamada);
      expect(trava).toBeGreaterThan(-1);
      expect(chama).toBeGreaterThan(trava);
      // Nada da conta ficou na pública: nem laço, nem modelo, nem as funções de aplicar.
      expect(pub).not.toMatch(/\bfor _alvo\b|_modelo|ordem_aplicar_modelo_/);
      expect(pub).toContain('returns integer');

      const int = junto(tirarComentarios(funcao(sql, `private.${interna}`)));
      expect(int).toContain('returns integer');
      expect(int).not.toContain('has_role(auth.uid()');
      expect(int).not.toContain('auth.uid()');
      // A interna nasce antes da pública que a chama.
      expect(sql.indexOf(`create or replace function private.${interna}(`))
        .toBeLessThan(sql.indexOf(`create or replace function calendario.${publica}(`));
    }
    // A validação de tamanho das entradas continua na porta pública.
    expect(junto(funcao(sql, 'calendario.propagar_ordem_pacote'))).toContain('if length(_categoria) > 200 or length(_subcategoria) > 200 then');
    expect(junto(funcao(sql, 'calendario.propagar_ordem_tipo_operacao'))).toContain('if length(_tipo) > 200 then');
  });

  it('o encaixe por vagas só troca as ações do método entre si e renumera 10, 20, 30 só onde muda', () => {
    const j = junto(tirarComentarios(funcao(sql, 'private.ordem_encaixar_bloco_evento')));
    expect(j).toContain('row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga');
    expect(j).toContain('coalesce(coalesce(a.is_user_created, false) = false and a.what_to_do = any (_textos), false) as casada');
    expect(j).toContain('select id, vaga from atual where not casada');
    expect(j).toContain('a.sort_order is distinct from (f.vaga * 10)::integer');
  });

  it('texto repetido: a k-ésima cópia do evento casa com a k-ésima do modelo (evento e operação)', () => {
    // Caso real: 4 "Mostre item [coloque o nome do item aqui]..." na sugestão de
    // Natal. Com a 1ª ocorrência para todas, o modelo [A, D, B, D, C, D, D]
    // virava [A, D, D, D, D, B, C] no evento do buffet.
    const ev = junto(tirarComentarios(funcao(sql, 'private.ordem_encaixar_bloco_evento')));
    expect(ev).not.toContain('array_position');
    expect(ev).toContain('row_number() over (partition by t.texto order by t.pos) as k from unnest(_textos) with ordinality as t(texto, pos)');
    expect(ev).toContain('row_number() over (partition by what_to_do order by vaga) as k from atual where casada');
    expect(ev).toContain('left join modelo m on m.texto = c.what_to_do and m.k = c.k');
    // Cópia a mais no evento: logo depois da última cópia do modelo.
    expect(ev).toContain('order by coalesce(m.pos, (select max(m2.pos) from modelo m2 where m2.texto = c.what_to_do)), c.vaga');

    const op = junto(tirarComentarios(funcao(sql, 'private.ordem_aplicar_modelo_operacao')));
    expect(op).not.toContain('min(m.ord)');
    expect(op).toContain("row_number() over (partition by x.m->>'bloco', x.m->>'texto' order by x.ord) as k");
    expect(op).toContain('row_number() over (partition by bloco, what_to_do order by vaga) as k from casavel where casada');
    expect(op).toContain('left join modelo m on m.bloco = c.bloco and m.texto = c.what_to_do and m.k = c.k');
    expect(op).toContain('order by coalesce(m.ord, (select max(m2.ord) from modelo m2 where m2.bloco = c.bloco and m2.texto = c.what_to_do)), c.vaga');
  });

  it('as propagações só contam (e só tocam) o evento ou a operação que tem ação', () => {
    // O número volta para o aviso da tela de modelo: evento sem ação nenhuma
    // ("Loja Maria Modas") não recebeu nada.
    const comAcao = 'and exists (select 1 from calendario.actions a where a.event_id = e.id)';
    const comAcaoOp = 'and exists (select 1 from calendario.operacao_acoes oa where oa.operacao_id = o.id)';
    const sugestao = junto(tirarComentarios(funcao(sql, 'private.ordem_propagar_sugestao')));
    expect(sugestao).toContain(`and e.event_date = _s.event_date)) ${comAcao} loop`);
    const pacote = junto(tirarComentarios(funcao(sql, 'private.ordem_propagar_pacote')));
    expect(pacote).toContain(`where s.suggested_event_id = e.suggested_event_id)) ${comAcao} loop`);
    expect(pacote).toContain(`and t.pacote_subcategoria = _subcategoria ${comAcaoOp} loop`);
    const tipo = junto(tirarComentarios(funcao(sql, 'private.ordem_propagar_tipo_operacao')));
    expect(tipo).toContain(`where o.tipo_key = _tipo ${comAcaoOp} loop`);
  });

  it('a ordem do modelo do evento: o evento do admin, depois a sugestão, depois o pacote', () => {
    const j = junto(tirarComentarios(funcao(sql, 'private.ordem_modelo_do_evento')));
    const admin = j.indexOf("calendario.has_role(e.user_id, 'admin'::calendario.app_role)");
    const sugestao = j.indexOf('from calendario.suggested_event_actions s');
    const pacote = j.indexOf('from calendario.action_templates t');
    expect(admin).toBeGreaterThan(-1);
    expect(sugestao).toBeGreaterThan(admin);
    expect(pacote).toBeGreaterThan(sugestao);
    expect(j).toContain('order by a.category_order nulls last, a.sort_order nulls last, a.created_at, a.id');
    expect(j).toContain('e.id <> _e.id');
  });

  it('salvar a ordem de uma tabela: o padrão é só do admin; a do usuário tem teto', () => {
    const j = junto(tirarComentarios(funcao(sql, 'calendario.salvar_ordem_tabela')));
    const padrao = j.indexOf('if coalesce(_padrao, false) then');
    const trava = j.indexOf("if not calendario.has_role(_eu, 'admin'::calendario.app_role) then", padrao);
    expect(padrao).toBeGreaterThan(-1);
    expect(trava).toBeGreaterThan(padrao);
    expect(j).toContain('values (null, _tabela, _coluna, coalesce(_asc, true)) on conflict (tabela) where user_id is null');
    expect(j).toContain('values (_eu, _tabela, _coluna, coalesce(_asc, true)) on conflict (user_id, tabela) where user_id is not null');
    expect(j).toContain('>= 200 then');
    const limpar = junto(tirarComentarios(funcao(sql, 'calendario.limpar_ordem_tabela')));
    expect(limpar).toContain('delete from calendario.ordem_tabelas where user_id = auth.uid() and tabela = _tabela;');
  });

  it('as mensagens novas para o usuário seguem as regras de escrita', () => {
    const mensagens = [...semComentario.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])
      .filter((m) => !/^(Only admins|Input too long|Ordem inválida)/.test(m));
    expect(mensagens.length).toBeGreaterThan(5);
    for (const m of mensagens) {
      // Maiúscula só na primeira palavra (Regra+ é nome próprio).
      const palavras = m.replace('Regra+', 'regra').split(/\s+/).slice(1);
      for (const p of palavras) expect(p).toBe(p.toLowerCase());
      expect(m).not.toMatch(/, e /);
    }
  });

  it('o ROLLBACK derruba o que nasceu aqui e devolve propagate_action_order exatamente como era', () => {
    const r = junto(tirarComentarios(rollback));
    for (const { nome, assinatura } of RPCS.filter((x) => x.nome !== 'propagate_action_order')) {
      expect(r).toContain(`drop function if exists calendario.${nome}(${assinatura});`);
    }
    for (const { nome, assinatura } of INTERNAS) {
      expect(r).toContain(`drop function if exists private.${nome}(${assinatura});`);
    }
    expect(r).toContain('drop table if exists calendario.ordem_tabelas;');
    expect(r).toContain('drop table if exists calendario.ordem_propria;');
    expect(r).not.toContain('drop function if exists calendario.propagate_action_order');

    const deVolta = junto(tirarComentarios(funcao(rollback, 'calendario.propagate_action_order')));
    const deAntes = junto(tirarComentarios(funcao(original, 'calendario.propagate_action_order')));
    expect(deVolta).toBe(deAntes);
    expect(deVolta).not.toContain('ordem_propria');

    // Recriada antes de a função interna que a versão nova chama sair.
    expect(rollback.indexOf('create or replace function calendario.propagate_action_order'))
      .toBeLessThan(rollback.indexOf('drop function if exists private.ordem_encaixar_bloco_evento'));
    expect(r).toContain('revoke execute on function calendario.propagate_action_order(text, date, text, jsonb) from public, anon;');
    expect(r).toContain('grant execute on function calendario.propagate_action_order(text, date, text, jsonb) to authenticated, service_role;');
    // O cabeçalho diz o que apaga e a ordem com o site.
    expect(rollback).toMatch(/APAGA DADOS/);
    expect(rollback).toMatch(/ORDEM COM O SITE/);
  });

  it('propagate_category_order fica como está', () => {
    expect(sql).not.toContain('propagate_category_order');
  });
});

describe('a ordem de entrega, uma vez, no que já existe (seção 7)', () => {
  // O caso de 06/10/2026: "Editar ações de eventos" (tipo Social), etapa
  // Comercial com 45, 45, 50, 20, e o dono: "por que ainda não arrumou". A
  // ordem de entrega é a regra; a migração arruma o que já existe uma vez.
  const secao7 = sql.slice(sql.indexOf('-- 7. A ORDEM DE ENTREGA, UMA VEZ, NO QUE JÁ EXISTE'));
  const s7 = tirarComentarios(secao7);

  it('a seção 7 fica no fim, depois de todas as funções e antes do reload do PostgREST', () => {
    expect(sql.indexOf('-- 7. A ORDEM DE ENTREGA')).toBeGreaterThan(-1);
    expect(s7).not.toMatch(/create (or replace )?function/);
    expect(sql.indexOf('-- 7. A ORDEM DE ENTREGA'))
      .toBeGreaterThan(sql.lastIndexOf('grant execute on function'));
    expect(sql.indexOf('-- 7. A ORDEM DE ENTREGA')).toBeLessThan(sql.lastIndexOf("notify pgrst, 'reload schema';"));
  });

  it('a foto de antes: tabela em private, fechada para todos, com as cinco tabelas de ordem', () => {
    const j = junto(s7);
    expect(j).toContain(`create table if not exists ${BACKUP} ( tabela text not null, id uuid not null, sort_order integer, category_order integer, primary key (tabela, id) );`);
    expect(j).toContain(`alter table ${BACKUP} enable row level security;`);
    expect(j).toContain(`revoke all on ${BACKUP} from public, anon, authenticated, service_role;`);
    expect(j).not.toMatch(new RegExp(`grant [^;]* on ${escapar(BACKUP)}`));
    expect(j).not.toMatch(new RegExp(`create policy [^;]* on ${escapar(BACKUP)}`));

    const insercao = junto(comando(s7, `insert into ${BACKUP}`));
    expect(insercao).not.toBe('');
    for (const { tabela, apelido, categoria } of COM_ORDEM) {
      const col = categoria ? `${apelido}.category_order` : 'null::integer';
      expect(insercao).toContain(`select '${tabela}', ${apelido}.id, ${apelido}.sort_order, ${col} from calendario.${tabela} ${apelido}`);
    }
    // Rodar de novo não troca a foto: a de antes é a da primeira vez.
    expect(insercao).toMatch(/on conflict \(tabela, id\) do nothing;$/);
  });

  it('a foto é tirada antes de qualquer número mudar', () => {
    const foto = s7.indexOf(`insert into ${BACKUP}`);
    const primeiraMudanca = s7.search(/\bupdate calendario\.|\bdo \$\$/);
    expect(foto).toBeGreaterThan(-1);
    expect(primeiraMudanca).toBeGreaterThan(foto);
    // E nada antes da seção 7 mexe em número de ação nem de modelo fora das funções.
    const antes = tirarComentarios(sql.slice(0, sql.indexOf('-- 7. A ORDEM DE ENTREGA')));
    const foraDasFuncoes = antes.replace(/\nas (\$[a-z]*\$)[\s\S]*?\1;/g, '');
    expect(foraDasFuncoes).not.toMatch(/\bupdate calendario\./);
    expect(foraDasFuncoes).not.toMatch(/\bdo \$\$/);
  });

  it('cada modelo é renumerado 1..n: etapas no lugar, dentro da etapa o que vence antes primeiro', () => {
    for (const { tabela, apelido, modelo, etapa } of MODELOS) {
      const r = junto(renumeracao(s7, tabela, apelido));
      // A posição da etapa é a menor sort_order dela (como a tela agrupa), empate pelo nome.
      const camposModelo = modelo.split(', ').map((c) => `${apelido}.${c}`).join(', ');
      expect(r).toContain(`min(${apelido}.sort_order) over (partition by ${camposModelo}, ${apelido}.${etapa}) as posicao_da_etapa`);
      // Um modelo inteiro numerado 1, 2, 3, na ordem de entrega dentro da etapa.
      expect(r).toContain(
        `row_number() over ( partition by ${modelo} order by posicao_da_etapa, ${etapa}, days_to_delivery desc nulls last, sort_order, created_at, id )::integer as pos`);
      expect(r).not.toMatch(/\* 10|\*10/);
      // Grava só o que muda.
      expect(r).toContain(`update calendario.${tabela} ${apelido} set sort_order = n.pos from nova n where ${apelido}.id = n.id and ${apelido}.sort_order is distinct from n.pos;`);
    }
    // Os modelos não têm category_order: nada aqui inventa a coluna neles.
    expect(junto(s7)).not.toMatch(/update calendario\.(action_templates|suggested_event_actions|operacao_templates) \w+ set [^;]*category_order/);
  });

  it('eventos e operações entram na ordem de entrega pelos prazos deles, sem descer pela sequência do modelo', () => {
    // Descer pela sequência do modelo tirava de ordem etapas que estavam em
    // ordem no evento: no modelo de Natal três ações de "Produção de fotos"
    // empatam em 78 dias e no evento estão com 40, 37 e 36 (viraria 36, 37, 40).
    const inicio = s7.indexOf('do $$');
    const fim = s7.indexOf('$$;', inicio + 5);
    expect(inicio).toBeGreaterThan(-1);
    expect(fim).toBeGreaterThan(inicio);
    const bloco = junto(s7.slice(inicio, fim + 3));
    // Depois das três renumerações dos modelos.
    for (const { tabela, apelido } of MODELOS) {
      expect(s7.indexOf(`update calendario.${tabela} ${apelido}\n`)).toBeLessThan(inicio);
    }
    // Cada etapa de evento sem marca, pela função nova.
    expect(bloco).toContain(
      'select distinct a.event_id, a.category_key from calendario.actions a where a.category_key is not null '
      + 'and not exists (select 1 from calendario.ordem_propria p where p.event_id = a.event_id and p.bloco = a.category_key) '
      + 'loop perform private.ordem_entrega_bloco_evento(_r.event_id, _r.category_key);');
    // Cada operação com ação.
    expect(bloco).toContain(
      'select distinct oa.operacao_id from calendario.operacao_acoes oa loop perform private.ordem_entrega_operacao(_r.operacao_id);');
    // Nada desce pela sequência do modelo, nem pelas públicas.
    expect(bloco).not.toMatch(/ordem_propagar_(sugestao|pacote|tipo_operacao)/);
    expect(bloco).not.toMatch(/ordem_aplicar_modelo_|ordem_encaixar_bloco_evento|ordem_modelo_d/);
    expect(bloco).not.toMatch(/calendario\.propagar_ordem_/);
    // As etapas ficam no lugar: nenhum category_order gravado e nenhum "true"
    // de mexer nos blocos.
    expect(bloco).not.toContain('category_order');
    expect(bloco).not.toMatch(/\btrue\b/);
    expect(bloco).not.toMatch(/\bupdate\b/);
  });

  it('a ordem de entrega no evento: prazos do evento, empate pela ordem do evento, etapa no lugar', () => {
    const corpo = funcao(sql, 'private.ordem_entrega_bloco_evento');
    const j = junto(tirarComentarios(corpo));
    // Os dias do próprio evento; sem dias, pela data de entrega (a conta da tela).
    expect(j).toContain('coalesce(a.days_to_delivery, e.event_date - a.delivery_date) as dias');
    expect(j).toContain('join calendario.events e on e.id = a.event_id');
    expect(j).toContain('row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga');
    // Mais dias primeiro, sem prazo no fim, empate pela ordem atual do evento.
    expect(j).toContain('row_number() over (order by dias desc nulls last, vaga) as n from atual where not da_casa');
    // As vagas do método trocam entre si; a ação do buffet fica na vaga dela.
    expect(j).toContain('select vaga, row_number() over (order by vaga) as n from atual where not da_casa');
    expect(j).toContain('select id, vaga from atual where da_casa');
    // Não casa pelo texto: a ação de texto editado também entra pelo prazo.
    expect(j).not.toMatch(/what_to_do|_textos/);
    // Etapa no lugar e marca a cargo de quem chama.
    expect(j).not.toContain('category_order');
    expect(j).not.toContain('ordem_propria');
    // Renumera 10, 20, 30 só onde muda.
    expect(j).toContain('set sort_order = (f.vaga * 10)::integer, updated_at = now()');
    expect(j).toContain('a.sort_order is distinct from (f.vaga * 10)::integer');
  });

  it('a ordem de entrega na operação: prazos da operação, etapas no lugar, etapa marcada intacta', () => {
    const j = junto(tirarComentarios(funcao(sql, 'private.ordem_entrega_operacao')));
    expect(j).toContain('oa.days_to_delivery as dias');
    // A posição da etapa é a da primeira ação dela, como a tela agrupa.
    expect(j).toContain('row_number() over (order by oa.sort_order, oa.created_at, oa.id) as geral');
    expect(j).toContain('select bloco, row_number() over (order by min(geral)) as pos from atual group by bloco');
    // Dentro da etapa: mais dias primeiro, empate pela ordem atual; a ação do
    // buffet e a etapa marcada ficam como estão.
    expect(j).toContain('exists (select 1 from calendario.ordem_propria p where p.operacao_id = _operacao_id and p.bloco = oa.bloco) as marcada');
    expect(j).toContain('row_number() over (partition by bloco order by dias desc nulls last, vaga) as n from atual where not da_casa and not marcada');
    expect(j).toContain('select id, bloco, vaga from atual where da_casa or marcada');
    // Nada do modelo entra na conta.
    expect(j).not.toMatch(/action_templates|operacao_templates|_modelo|what_to_do/);
    // A operação inteira 10, 20, 30, só onde muda.
    expect(j).toContain('row_number() over (order by e.pos, d.vaga) * 10 as pos');
    expect(j).toContain('oa.sort_order is distinct from f.pos::integer');
  });

  it('o ROLLBACK devolve os números de antes e apaga a foto ANTES de derrubar o resto', () => {
    const r = tirarComentarios(rollback);
    const primeiroDrop = r.search(/\bdrop (function|table)\b/);
    const apagaFoto = r.indexOf(`drop table if exists ${BACKUP};`);
    expect(apagaFoto).toBeGreaterThan(-1);
    expect(apagaFoto).toBe(primeiroDrop);

    for (const { tabela, apelido, categoria } of COM_ORDEM) {
      const u = junto(comando(r, `update calendario.${tabela} ${apelido}\n`));
      expect(u).not.toBe('');
      expect(r.indexOf(`update calendario.${tabela} ${apelido}\n`)).toBeLessThan(apagaFoto);
      expect(u).toContain(`from ${BACKUP} b where b.tabela = '${tabela}' and b.id = ${apelido}.id`);
      expect(u).toMatch(new RegExp(`set sort_order = b\\.sort_order${categoria ? ', category_order = b\\.category_order' : ''}`));
      if (categoria) {
        expect(u).toContain(`(${apelido}.sort_order is distinct from b.sort_order or ${apelido}.category_order is distinct from b.category_order)`);
      } else {
        expect(u).toContain(`${apelido}.sort_order is distinct from b.sort_order`);
        expect(u).not.toContain('category_order');
      }
    }
    // O cabeçalho avisa que a ordem de antes volta (e o que vem junto).
    expect(rollback).toMatch(/DEVOLVE A ORDEM DE ANTES/);
  });

  it('o ROLLBACK pode rodar de novo: os updates só rodam quando a foto existe', () => {
    const r = tirarComentarios(rollback);
    const guarda = r.indexOf("if to_regclass('private.ordem_antes_da_entrega_20261006') is not null then");
    const fimDaGuarda = r.indexOf('end if;', guarda);
    const apagaFoto = r.indexOf(`drop table if exists ${BACKUP};`);
    expect(guarda).toBeGreaterThan(r.lastIndexOf('do $$', guarda));
    expect(r.lastIndexOf('do $$', guarda)).toBeGreaterThan(-1);
    expect(fimDaGuarda).toBeGreaterThan(guarda);
    expect(apagaFoto).toBeGreaterThan(fimDaGuarda);
    // Todo update que lê a foto mora dentro da guarda.
    const leituras = [...r.matchAll(new RegExp(`from ${escapar(BACKUP)} b`, 'g'))].map((m) => m.index ?? -1);
    expect(leituras).toHaveLength(COM_ORDEM.length);
    for (const i of leituras) {
      expect(i).toBeGreaterThan(guarda);
      expect(i).toBeLessThan(fimDaGuarda);
    }
  });
});
