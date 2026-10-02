// A migração 20260929130000 (pedido do dono, 29/09/2026): documentos e anexos
// no histórico do negócio. Conferido no texto do SQL, sem banco (o ensaio no
// banco rodou à parte, dentro de um bloco desfeito).
//
// O que mais importa: o documento sempre com arquivo, o arquivo sempre da
// pasta do negócio do evento e já no storage, um arquivo num registro só, e o
// arquivo que está num evento sem poder ser trocado nem apagado. E a função da
// tela reescrita sem perder nada do que ela já fazia.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260929130000_historico_anexos.sql');
const anterior = ler('supabase/migrations/20260929120000_historico_do_negocio.sql');
const bucket = ler('supabase/migrations/20260803180000_crm_documentos_storage.sql');
const regraDoAdmin = ler('supabase/migrations/20260803200000_crm_admin_edita_tudo.sql');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O corpo inteiro de uma função, do "create" até o "$fn$;" que a fecha. */
function funcao(texto: string, nome: string): string {
  const inicio = texto.search(new RegExp(`create (or replace )?function ${escapar(nome)}\\(`));
  if (inicio < 0) throw new Error(`função ${nome} não encontrada`);
  const fim = texto.indexOf('$fn$;', inicio);
  if (fim < 0) throw new Error(`função ${nome} sem o $fn$; do fim`);
  return texto.slice(inicio, fim + 5);
}

/** O cabeçalho da função (até o primeiro $fn$): language, security, search_path. */
const cabecalho = (bloco: string) => bloco.slice(0, bloco.indexOf('$fn$'));

/** O texto sem os comentários de linha, para as buscas não acharem texto de comentário. */
const semComentarios = (texto: string) => texto.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** A lista entre parênteses logo depois de um trecho: "x in ('a', 'b')" dá ['a', 'b']. */
function listaDepois(texto: string, trecho: string): string[] {
  const i = texto.indexOf(trecho);
  if (i < 0) throw new Error(`trecho não encontrado: ${trecho}`);
  const abre = texto.indexOf('(', i + trecho.length - 1);
  const fecha = texto.indexOf(')', abre);
  return [...texto.slice(abre, fecha).matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

/** Uma política inteira: do create policy até o ");" que a fecha. */
function politica(texto: string, nome: string): string {
  const inicio = texto.lastIndexOf(`create policy ${nome} on storage.objects`);
  if (inicio < 0) throw new Error(`política ${nome} não encontrada`);
  return texto.slice(inicio, texto.indexOf('\n  );', inicio) + 5);
}

const TRAVESSAO = String.fromCharCode(0x2014);
const codigo = semComentarios(sql);
const tela = funcao(sql, 'public.lead_evento_da_tela');
const telaAntes = funcao(anterior, 'public.lead_evento_da_tela');

const TIPOS = ['etapa', 'campo', 'nota', 'contato', 'proposta', 'documento', 'compromisso', 'interacao'];
const TIPOS_DOCUMENTO = ['contrato', 'comprovante', 'foto', 'outro'];
const MIMES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const EM_EVENTO = 'not private.anexo_no_historico(name)';
const pergunta = funcao(sql, 'private.anexo_no_historico');

describe('a migração dos anexos do histórico', () => {
  it('segue o padrão: lock_timeout antes de tudo, sem travessão, schema recarregado no fim', () => {
    expect(sql).not.toContain(TRAVESSAO);
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|grant|insert|update|do) /m));
    const i = sql.indexOf("notify pgrst, 'reload schema';");
    expect(i).toBeGreaterThan(sql.lastIndexOf('create policy'));
    expect(sql.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
  });

  it('não mexe no que não é dela: sem update, delete, gatilho novo nem dado novo; o único grant é o da pergunta dos anexos', () => {
    expect(codigo).not.toMatch(/\b(insert into|update|delete from) public\.lead_evento\b/);
    expect([...codigo.matchAll(/^grant .*$/gm)].map((m) => m[0]))
      .toEqual(['grant execute on function private.anexo_no_historico(text) to authenticated;']);
    expect(codigo).not.toMatch(/\b(create|drop) trigger\b/);
    expect(codigo).not.toMatch(/insert into storage\./);
    expect(codigo).not.toMatch(/storage\.buckets/);
  });

  describe('as travas da tabela', () => {
    it('trocadas pelo nome, com o documento e os tipos dele', () => {
      for (const nome of ['lead_evento_tipo_check', 'lead_evento_subtipo_check', 'lead_evento_anexos_check']) {
        const drop = sql.indexOf(`alter table public.lead_evento drop constraint if exists ${nome};`);
        const add = sql.indexOf(`alter table public.lead_evento add constraint ${nome}`);
        expect(drop, nome).toBeGreaterThan(-1);
        expect(add, nome).toBeGreaterThan(drop);
      }
      expect(listaDepois(sql, 'check (tipo in (')).toEqual(TIPOS);
      const subtipos = sql.slice(sql.indexOf('add constraint lead_evento_subtipo_check'), sql.indexOf('drop constraint if exists lead_evento_anexos_check'));
      expect(listaDepois(subtipos, "when 'documento'   then coalesce(subtipo in (")).toEqual(TIPOS_DOCUMENTO);
      expect(subtipos).toContain('else false');
    });

    it('os subtipos de antes continuam iguais', () => {
      const antes = anterior.slice(anterior.indexOf('constraint lead_evento_subtipo_check'), anterior.indexOf('constraint lead_evento_texto_obrigatorio'));
      const agora = sql.slice(sql.indexOf('add constraint lead_evento_subtipo_check'), sql.indexOf('drop constraint if exists lead_evento_anexos_check'));
      for (const tipo of ['campo', 'contato', 'proposta', 'compromisso']) {
        const trecho = `when '${tipo}'`.padEnd(18, ' ') + ' then coalesce(subtipo in (';
        expect(listaDepois(agora, trecho), tipo).toEqual(listaDepois(antes, trecho));
      }
      for (const linha of ["when 'etapa'       then subtipo is null", "when 'nota'        then subtipo is null",
        "when 'interacao'   then subtipo is not null"]) {
        expect(antes).toContain(linha);
        expect(agora).toContain(linha);
      }
    });

    it('o texto obrigatório segue só em nota e contato: a trava de antes fica como está', () => {
      expect(codigo).not.toContain('lead_evento_texto_obrigatorio');
      expect(anterior).toContain("check (tipo not in ('nota', 'contato') or nullif(btrim(texto), '') is not null)");
    });

    it('anexo só nos quatro tipos da tela, lista de 1 a 5, documento nunca sem', () => {
      const trava = sql.slice(sql.indexOf('add constraint lead_evento_anexos_check'), sql.indexOf('comment on table'));
      expect(trava).toMatch(/when not dados \? 'anexos'\s+then tipo <> 'documento'/);
      expect(listaDepois(trava, 'when tipo not in (')).toEqual(['nota', 'contato', 'proposta', 'documento']);
      expect(trava).toMatch(/when jsonb_typeof\(dados -> 'anexos'\) <> 'array'\s+then false/);
      expect(trava).toContain("else jsonb_array_length(dados -> 'anexos') between 1 and 5");
    });

    it('o índice GIN dos anexos, com jsonb_path_ops', () => {
      expect(sql).toContain('create index if not exists idx_lead_evento_anexos on public.lead_evento\n'
        + "  using gin ((dados -> 'anexos') jsonb_path_ops);");
    });

    it('a pergunta "este arquivo está no histórico?" roda sem o RLS de quem pergunta, para o índice entrar', () => {
      // Com o RLS, o @> (não leakproof) fica depois da regra do buffet e o índice
      // não entra: na revisão de 29/09/2026, 4,8 s por pergunta com 5.383 eventos.
      expect(pergunta.startsWith('create or replace function private.anexo_no_historico(p_caminho text)')).toBe(true);
      expect(cabecalho(pergunta)).toContain('returns boolean');
      expect(cabecalho(pergunta)).toContain('language sql');
      expect(cabecalho(pergunta)).toContain('stable');
      expect(cabecalho(pergunta)).toContain('security definer');
      expect(cabecalho(pergunta)).toContain("set search_path = ''");
      // A mesma expressão do índice, senão ele não serve.
      expect(pergunta).toContain("select 1 from public.lead_evento e\n"
        + "     where e.dados -> 'anexos' @> jsonb_build_array(jsonb_build_object('caminho', p_caminho))");
      expect(sql).toContain('revoke execute on function private.anexo_no_historico(text) from public, anon;');
      // Criada antes de quem a usa: o gatilho da tela e as políticas do storage.
      const criada = sql.indexOf('create or replace function private.anexo_no_historico');
      expect(criada).toBeLessThan(sql.indexOf('create or replace function public.lead_evento_da_tela'));
      expect(criada).toBeLessThan(sql.indexOf('create policy'));
      // Ninguém mais pergunta direto na tabela (com o RLS de quem pergunta).
      expect(codigo.split('from public.lead_evento').length - 1).toBe(1);
    });
  });

  describe('o registro pela tela', () => {
    it('continua rodando como quem grava, com o mesmo gatilho e sem execute para a tela', () => {
      expect(tela.startsWith('create or replace function public.lead_evento_da_tela()')).toBe(true);
      expect(cabecalho(tela)).toContain('returns trigger');
      expect(cabecalho(tela)).toContain('security invoker');
      expect(cabecalho(tela)).toContain("set search_path = ''");
      expect(tela).toContain("if current_user not in ('authenticated', 'anon') then\n    return new;");
      expect(sql).toContain('revoke execute on function public.lead_evento_da_tela() from public, anon, authenticated;');
    });

    it('aceita o documento, com o tipo do documento obrigatório', () => {
      expect(listaDepois(tela, 'if new.tipo is null or new.tipo not in (')).toEqual(['nota', 'contato', 'proposta', 'documento']);
      expect(listaDepois(tela, "if new.tipo = 'documento' and coalesce(new.subtipo not in (")).toEqual(TIPOS_DOCUMENTO);
    });

    it('mantém tudo o que já fazia: canais, texto, valor, negócio pelo RLS, autor, origem, transação e a janela de 90 dias', () => {
      const trechos = [
        "new.subtipo := nullif(btrim(new.subtipo), '');",
        "if new.tipo = 'nota' and new.subtipo is not null then",
        "if new.tipo = 'contato' and coalesce(new.subtipo not in ('ligacao', 'whatsapp', 'email', 'reuniao', 'visita'), true) then",
        "if new.tipo = 'proposta' and coalesce(new.subtipo not in ('whatsapp', 'email', 'presencial', 'outro'), true) then",
        "new.texto := nullif(btrim(new.texto), '');",
        "if new.tipo in ('nota', 'contato') and new.texto is null then",
        'if char_length(new.texto) > 4000 then',
        "elsif jsonb_typeof(_valor) <> 'number' then",
        "elsif (_valor #>> '{}')::numeric < 0 then",
        "new.dados := jsonb_build_object('valor', _valor);",
        'select l.empresa_id into _empresa from public.fato_lead l where l.id = new.lead_id;',
        'new.empresa_id := _empresa;',
      ];
      for (const t of trechos) {
        expect(telaAntes, t).toContain(t);
        expect(tela, t).toContain(t);
      }
      // O fim da função (autor, cargo, origem, transação, fonte, data) é o mesmo, letra por letra.
      const fim = (f: string) => f.slice(f.indexOf("  new.origem := 'equipe';"));
      expect(fim(tela)).toBe(fim(telaAntes));
    });

    it('reconstrói os dados só com as chaves permitidas', () => {
      // Os anexos são lidos antes de os dados serem refeitos.
      const lidos = tela.indexOf("_anexos := case when jsonb_typeof(new.dados) = 'object' then new.dados -> 'anexos' end;");
      expect(lidos).toBeGreaterThan(-1);
      expect(lidos).toBeLessThan(tela.indexOf("if new.tipo = 'proposta' then"));
      expect(tela).toContain("new.dados := '{}'::jsonb;");
      expect(tela).toContain("new.dados := new.dados || jsonb_build_object('anexos', _limpos);");
      // Cada arquivo sai só com as quatro chaves.
      expect(tela).toContain("'caminho', _caminho, 'nome', _nome, 'tamanho', _tamanho::integer, 'mime', _mime));");
      expect(tela).not.toMatch(/new\.dados := new\.dados \|\| (?!jsonb_build_object\('anexos', _limpos\))/);
    });

    it('documento sem arquivo não entra; lista vazia é o mesmo que nenhum anexo', () => {
      expect(tela).toContain("if _anexos is null or jsonb_typeof(_anexos) = 'null' or _anexos = '[]'::jsonb then\n"
        + "    if new.tipo = 'documento' then\n"
        + "      raise exception 'Anexe o arquivo do documento'");
      expect(tela).toContain("if jsonb_typeof(_anexos) <> 'array' then");
      expect(tela).toContain('if jsonb_array_length(_anexos) > 5 then');
    });

    it('os anexos são conferidos com o negócio já lido: a pasta é a do buffet e do negócio deste evento', () => {
      const negocio = tela.indexOf('new.empresa_id := _empresa;');
      expect(negocio).toBeLessThan(tela.indexOf("if _anexos is null or jsonb_typeof(_anexos) = 'null'"));
      expect(tela).toContain("_pasta := _empresa::text || '/negocio/' || new.lead_id::text || '/';");
      expect(tela).toContain("if split_part(_caminho, '/', 1) <> _empresa::text then");
      expect(tela).toContain('if left(_caminho, char_length(_pasta)) <> _pasta then');
      expect(tela).toContain("!~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]{1,5}$' then");
      expect(tela).toContain('if _caminho = any (_caminhos) then');
    });

    it('o padrão do caminho aceita o que a tela sobe e recusa o resto', () => {
      const padrao = new RegExp(tela.match(/!~ '([^']+)'/)![1]);
      expect(padrao.test('3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f.pdf')).toBe(true);
      expect(padrao.test('3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f.heic')).toBe(true);
      expect(padrao.test('3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f.PDF')).toBe(false);
      expect(padrao.test('3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f.abcdef')).toBe(false);
      expect(padrao.test('3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f')).toBe(false);
      expect(padrao.test('x/3f2b8c1e-0d4a-4b6e-9c7f-1a2b3c4d5e6f.pdf')).toBe(false);
      expect(padrao.test('contrato.pdf')).toBe(false);
    });

    it('nome, tamanho e tipo do arquivo como o bucket aceita', () => {
      expect(tela).toContain("_nome := case when jsonb_typeof(_anexo -> 'nome') = 'string' then btrim(_anexo ->> 'nome') end;");
      expect(tela).toContain('if coalesce(char_length(_nome), 0) not between 1 and 200 then');
      expect(tela).toContain('if _tamanho is null or _tamanho <> trunc(_tamanho) or _tamanho < 1 then');
      expect(tela).toContain('if _tamanho > 10485760 then');
      expect(bucket).toContain('10485760,  -- 10 MB');
      expect(listaDepois(tela, 'if _mime is null or _mime not in (')).toEqual(MIMES);
      // Os mesmos cinco que o bucket aceita (allowed_mime_types de crm-documentos).
      const lista = bucket.slice(bucket.indexOf('array['), bucket.indexOf(']', bucket.indexOf('array[')));
      expect([...lista.matchAll(/'([^']*)'/g)].map((m) => m[1])).toEqual(MIMES);
    });

    it('o arquivo precisa estar no storage e em nenhum outro evento', () => {
      expect(tela).toContain("if not exists (select 1 from storage.objects o\n"
        + "                      where o.bucket_id = 'crm-documentos' and o.name = _caminho) then");
      expect(tela).toContain("perform pg_advisory_xact_lock(hashtextextended('lead_evento.anexo:' || _caminho, 0));");
      expect(tela).toContain('if private.anexo_no_historico(_caminho) then');
      // A trava vem antes da conferência, senão dois registros ao mesmo tempo passariam juntos.
      expect(tela.indexOf('pg_advisory_xact_lock')).toBeLessThan(tela.indexOf('private.anexo_no_historico(_caminho)'));
    });

    it('toda recusa sai em português, sem travessão, como check_violation (o negócio sumido segue no_data_found)', () => {
      const recusas = [...tela.matchAll(/raise exception '([^']*)'[^;]*?using errcode = '(\w+)'/gs)];
      expect(recusas.length).toBeGreaterThanOrEqual(20);
      for (const [, msg, codigoDoErro] of recusas) {
        expect(msg, msg).toMatch(/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/);
        expect(msg, msg).not.toContain(TRAVESSAO);
        expect(codigoDoErro, msg).toBe(msg === 'Negócio não encontrado' ? 'no_data_found' : 'check_violation');
      }
      for (const msg of ['Anexe o arquivo do documento', 'O arquivo é de outro buffet', 'O arquivo não é deste negócio',
        'Cada registro leva até 5 arquivos', 'Cada arquivo pode ter até 10 MB', 'Só PDF ou foto (JPG, PNG, WEBP ou HEIC)',
        'O mesmo arquivo entrou duas vezes no registro']) {
        expect(tela).toContain(`'${msg}'`);
      }
    });
  });

  describe('o arquivo do histórico não some', () => {
    it('só trocar e apagar mudam; ler e subir ficam como estão', () => {
      const politicas = [...codigo.matchAll(/create policy (\w+) on storage\.objects for (\w+)/g)].map((p) => `${p[1]} ${p[2]}`);
      expect(politicas).toEqual(['crm_doc_update update', 'crm_doc_delete delete']);
      expect(codigo).toContain('drop policy if exists crm_doc_update on storage.objects;');
      expect(codigo).toContain('drop policy if exists crm_doc_delete on storage.objects;');
      expect(codigo).not.toMatch(/crm_doc_(leitura|insert)/);
    });

    it('a regra de hoje, sem tirar nada, e o arquivo fora de qualquer evento', () => {
      for (const nome of ['crm_doc_update', 'crm_doc_delete']) {
        const antes = politica(regraDoAdmin, nome);
        const agora = politica(sql, nome);
        // A regra de hoje é o começo da nova; depois dela, só o "e não está em evento".
        const semFim = antes.slice(0, antes.length - '\n  );'.length);
        expect(agora.startsWith(semFim), nome).toBe(true);
        expect(agora.slice(semFim.length)).toBe(`\n    and ${EM_EVENTO}\n  );`);
        expect(agora, nome).toContain('to authenticated\n  using (');
        expect(agora, nome).not.toContain('with check');
      }
    });
  });
});
