// A migração 20261006210000 (pedido do dono, 06/10/2026): a ação nova que o
// admin publica entra na etapa de cada buffet pelo prazo e não mais no fim.
// Conferido no texto do SQL, sem banco (a migração não é aplicada por esta
// frente).
//
// Duas partes. A primeira lê o SQL e confere cada passo da conta (o mesmo
// resto de antes, a posição da etapa, a exceção da outra coluna, o lugar pelo
// prazo, a renumeração só onde muda, o rollback igual ao banco de hoje). A
// segunda refaz a conta do SQL, passo a passo, sobre etapas de exemplo: a
// etapa em ordem, a fora de ordem, a com oculta, a marcada por outra coluna,
// a etapa sem número. O modelo é amarrado ao SQL pelos trechos da primeira
// parte e às regras da tela pelas funções de src/lib/acoes-ordem.ts: o lugar
// entre as visíveis é sempre o de posicaoPelaEntrega e a exceção é sempre a
// de escolheuOutraColuna.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { escolheuOutraColuna, posicaoPelaEntrega } from '@/lib/acoes-ordem';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261006210000_acao_nova_pelo_prazo.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261006210000_acao_nova_pelo_prazo.sql');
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

const NOME = 'calendario.propagate_new_action';
const ASSINATURA = 'text, date, text, text, integer';
const TRAVESSOES = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];

const nova = junto(tirarComentarios(funcao(sql, NOME)));
const deAntes = junto(tirarComentarios(funcao(original, NOME)));
const deVolta = junto(tirarComentarios(funcao(rollback, NOME)));

/** Pedaços da versão de antes que a nova tem que manter iguais ("mesmo resto"). */
const MESMO_RESTO = [
  // Assinatura e cabeçalho.
  `create or replace function ${NOME}( _event_name text, _event_date date, _category_key text, _what_to_do text, _days_to_delivery integer ) returns void language plpgsql security definer set search_path to 'calendario', 'public' as $$`,
  // A trava de admin e os limites de tamanho.
  "if not calendario.has_role(auth.uid(),'admin') then raise exception 'Only admins can propagate changes'; end if;",
  "if length(_what_to_do) > 1000 or length(_category_key) > 200 then raise exception 'Input too long'; end if;",
  // O cadeado vem da ação de origem.
  'select a.editable, a.hideable into _editable, _hideable from calendario.actions a join calendario.events e on e.id = a.event_id where e.user_id = auth.uid() and e.name = _event_name and e.event_date = _event_date and a.category_key = _category_key and a.what_to_do = _what_to_do limit 1;',
  // Todo evento de mesmo nome e data, menos o que já tem a ação.
  'for _evt in select id, user_id, event_date from calendario.events where name = _event_name and event_date = _event_date loop',
  '_delivery := _evt.event_date - _days_to_delivery;',
  'if not exists (select 1 from calendario.actions where event_id = _evt.id and category_key = _category_key and what_to_do = _what_to_do) then',
  // O mesmo insert, com as mesmas colunas.
  "insert into calendario.actions (event_id, user_id, category_key, what_to_do, days_to_delivery, delivery_date, status, editable, hideable, category_order, sort_order) values (_evt.id, _evt.user_id, _category_key, _what_to_do, _days_to_delivery, _delivery, 'Pendente', coalesce(_editable, true), coalesce(_hideable, true), _bloco, _pos);",
];

/** A posição da etapa (category_order) da cópia, como está no SQL. */
const BLOCO = junto(`
  select max(category_order), count(*) > 0 into _bloco, _tem_etapa
    from calendario.actions where event_id = _evt.id and category_key = _category_key;
  if not _tem_etapa then
    select case when bool_or(category_order is null) then null
                else coalesce(max(category_order), 0) + 1 end into _bloco
      from calendario.actions where event_id = _evt.id;
  end if;`);

/** A conferência da tabela das marcas. */
const GUARDA = "_outra := false; if to_regclass('calendario.ordem_propria') is not null then";

/** A marca de "outra coluna", como está no SQL. */
const EXCECAO = junto(`
  ${GUARDA}
    select exists (
      select 1
        from calendario.ordem_propria p
       where p.event_id = _evt.id
         and p.bloco = _category_key
         and p.coluna is not null
         and not (
           coalesce(p.direcao, 'asc') = 'asc'
           and (p.coluna in ('data', 'dias')
                or exists (select 1
                             from calendario.acao_colunas c
                            where c.id::text = p.coluna
                              and c.chave in ('data', 'dias')))
         )
    ) into _outra;
  end if;`);

describe('migração 20261006210000: a ação nova publicada entra pelo prazo', () => {
  it('reescreve só propagate_new_action, com a mesma assinatura, a mesma trava e o mesmo resto', () => {
    const codigo = tirarComentarios(sql);
    expect(codigo.match(/create (or replace )?function/g)).toHaveLength(1);
    for (const pedaco of MESMO_RESTO) {
      // O pedaço é de fato da versão de antes e a nova o mantém.
      expect(deAntes).toContain(pedaco);
      expect(nova).toContain(pedaco);
    }
    // Fora do corpo da função não há escrita nenhuma: a migração não mexe em dados.
    const foraDaFuncao = codigo.replace(funcao(codigo, NOME), '');
    expect(foraDaFuncao).not.toMatch(/\b(update|insert|delete)\b/i);
  });

  it('a etapa que já existe guarda o número dela, mesmo nulo; a que não existe vai para o fim', () => {
    expect(nova).toMatch(/_tem_etapa boolean;/);
    expect(nova).toContain(BLOCO);
    // A versão de antes tomava o max nulo por etapa que não existe: num evento
    // sem category_order a cópia ganhava 1 e a etapa pulava para o topo.
    expect(deAntes).toContain('if _bloco is null then');
    expect(nova).not.toContain('if _bloco is null then');
    // O número da etapa só é lido antes do insert e nunca regravado.
    expect(nova.indexOf(BLOCO)).toBeLessThan(nova.indexOf('insert into calendario.actions'));
  });

  it('sem a tabela das marcas a função não quebra: a nova entra pelo prazo', () => {
    // A marca só é lida dentro da conferência com to_regclass; fora dela, _outra é falso.
    const guarda = nova.indexOf(GUARDA);
    expect(guarda).toBeGreaterThan(-1);
    const fimDaGuarda = nova.indexOf('end if;', guarda);
    const usos = [...nova.matchAll(/ordem_propria/g)].map((m) => m.index ?? -1);
    expect(usos).toHaveLength(2);
    for (const i of usos) {
      expect(i).toBeGreaterThanOrEqual(guarda);
      expect(i).toBeLessThan(fimDaGuarda);
    }
    expect(nova.indexOf(GUARDA)).toBeLessThan(nova.indexOf('if _outra then'));
  });

  it('a exceção: etapa ordenada por outra coluna recebe a nova no fim, como antes', () => {
    expect(nova).toContain(EXCECAO);
    // No caso da exceção, o número é o fim da etapa e nada é renumerado.
    expect(nova).toContain(junto(`
      if _outra then
        select coalesce(max(sort_order), 0) + 10 into _pos
          from calendario.actions where event_id = _evt.id and category_key = _category_key;
      else`));
    const inicio = nova.indexOf('if _outra then');
    const ramoDoFim = nova.slice(inicio, nova.indexOf(' else ', inicio));
    expect(ramoDoFim).toContain('+ 10 into _pos');
    expect(ramoDoFim).not.toMatch(/\bupdate\b/);
  });

  it('pelo prazo: as visíveis que vencem antes ou no mesmo dia ficam acima, mesmo com a etapa fora de ordem', () => {
    // O prazo de cada ação é o da tela: os dias, ou a conta pela data de entrega.
    expect(nova).toContain('coalesce(a.days_to_delivery, _evt.event_date - a.delivery_date) as dias');
    // A vaga é a da etapa inteira, na ordem de hoje.
    expect(nova).toContain('row_number() over (order by a.sort_order nulls last, a.created_at, a.id) as vaga');
    expect(nova).toContain('where a.event_id = _evt.id and a.category_key = _category_key');
    // A pergunta "quem vence antes" olha só as visíveis, como a tela.
    expect(nova).toContain('select vaga, dias, row_number() over (order by vaga) as n from etapa where not oculta');
    // Depois da ÚLTIMA visível que vence antes ou no mesmo dia (posicaoPelaEntrega)
    // e não "enquanto está em ordem": a etapa fora de ordem também recebe pelo prazo.
    expect(nova).toContain(
      'case when _days_to_delivery is null then count(*) else coalesce(max(n) filter (where dias >= _days_to_delivery), 0) end as n',
    );
    expect(nova).not.toMatch(/estaNaOrdem|em_ordem/i);
    // Logo antes da primeira visível que vence depois; sem ela, o fim da etapa.
    expect(nova).toContain(
      'select coalesce( (select v.vaga from visiveis v join acima on v.n = acima.n + 1), (select count(*) + 1 from etapa)) into _vaga;',
    );
  });

  it('renumera a etapa 10, 20, 30 só onde muda, sem mexer na posição da etapa', () => {
    expect(nova).toContain(junto(`
      update calendario.actions a
         set sort_order = d.pos, updated_at = now()
        from (select e.id,
                     ((e.vaga + case when e.vaga >= _vaga then 1 else 0 end) * 10)::integer as pos
                from (select x.id,
                             row_number() over (order by x.sort_order nulls last, x.created_at, x.id) as vaga
                        from calendario.actions x
                       where x.event_id = _evt.id
                         and x.category_key = _category_key) e) d
       where a.id = d.id
         and a.sort_order is distinct from d.pos;`));
    expect(nova).toContain('_pos := _vaga * 10;');
    // A vaga é aberta antes de a nova nascer nela.
    expect(nova.indexOf('update calendario.actions a')).toBeLessThan(nova.indexOf('insert into calendario.actions'));
    // category_order não é regravado em lugar nenhum.
    expect(nova).not.toMatch(/set [^;]*category_order/);
  });

  it('mantém os grants e recarrega o esquema', () => {
    const c = junto(tirarComentarios(sql));
    expect(c).toContain(`revoke execute on function ${NOME}(${ASSINATURA}) from public, anon;`);
    expect(c).toContain(`grant execute on function ${NOME}(${ASSINATURA}) to authenticated, service_role;`);
    expect(c).not.toMatch(/grant execute on function calendario\.propagate_new_action\([^)]*\) to [^;]*anon/);
    expect(c).toMatch(/notify pgrst, 'reload schema';$/);
  });

  it('o rollback recria a função exatamente como está no banco hoje', () => {
    // O banco de 06/10/2026 (pg_get_functiondef) tem o corpo de 20260915220000
    // sem os comentários de dentro: comparado sem comentários, é igual.
    expect(deVolta).toBe(deAntes);
    expect(funcao(rollback, NOME)).not.toMatch(/--/);
    const r = junto(tirarComentarios(rollback));
    expect(r).not.toContain('ordem_propria');
    expect(r).toContain(`revoke execute on function ${NOME}(${ASSINATURA}) from public, anon;`);
    expect(r).toContain(`grant execute on function ${NOME}(${ASSINATURA}) to authenticated, service_role;`);
    expect(rollback).toMatch(/NÃO APAGA DADOS/);
    expect(rollback).toMatch(/ORDEM COM O SITE/);
    // Quem desfaz também a ordenação roda este antes (do mais novo para o mais
    // velho). A ordem trocada não quebra: a versão nova confere a tabela.
    expect(rollback).toMatch(/20261006120000_ordenacao_tabelas\.sql,\n-- rode ESTE primeiro/);
    expect(rollback).toMatch(/quando a tabela existe \(to_regclass\)/);
  });

  it('segue as regras de escrita (sem travessão)', () => {
    for (const texto of [sql, rollback]) {
      for (const t of TRAVESSOES) expect(texto).not.toContain(t);
    }
  });
});

// ── A conta do SQL refeita sobre etapas de exemplo ─────────────────────────

interface AcaoDoBanco {
  id: string;
  sort_order: number | null;
  /** A ordem de criação (o created_at), só para o desempate. */
  criada: number;
  hidden?: boolean;
  days_to_delivery: number | null;
  delivery_date?: string | null;
}

interface Marca { coluna: string | null; direcao: 'asc' | 'desc' | null }

/** As colunas do sistema em calendario.acao_colunas: o id da linha e a chave. */
const COLUNAS: ReadonlyMap<string, string> = new Map([
  ['a026a4b5-3821-4c04-9558-1ea8bff7e2ca', 'dias'], // Entrega
  ['ade04515-7169-4f55-ae99-2f84cdbb3c15', 'data'], // Data de entrega
  ['6e152ac5-bef4-4622-9d77-d75eb6824c6d', 'what_to_do'], // O que fazer
  ['f8137799-620b-4779-8bd2-f5b76a67caf1', 'status'], // Status
]);
const ENTREGA = 'a026a4b5-3821-4c04-9558-1ea8bff7e2ca';
const DATA_DE_ENTREGA = 'ade04515-7169-4f55-ae99-2f84cdbb3c15';
const O_QUE_FAZER = '6e152ac5-bef4-4622-9d77-d75eb6824c6d';
const STATUS = 'f8137799-620b-4779-8bd2-f5b76a67caf1';

const DIA = 86_400_000;
const EVENTO = '2026-12-25';

/** O trecho EXCECAO: marca com coluna que não é Entrega nem Data de entrega crescente. */
function outraColuna(marca: Marca | null): boolean {
  if (!marca || marca.coluna === null) return false;
  const deEntrega = ['data', 'dias'].includes(marca.coluna)
    || ['data', 'dias'].includes(COLUNAS.get(marca.coluna) ?? '');
  return !((marca.direcao ?? 'asc') === 'asc' && deEntrega);
}

/**
 * O trecho EXCECAO diz o mesmo que a regra das telas (escolheuOutraColuna),
 * com a chave que a tela tiraria da coluna: se a regra das telas mudar, o SQL
 * fica diferente dela e este teste quebra.
 */
function confereComARegraDaTela(marca: Marca) {
  expect(escolheuOutraColuna({
    coluna: marca.coluna,
    chave: marca.coluna ? (COLUNAS.get(marca.coluna) ?? marca.coluna) : null,
    direcao: marca.direcao,
  })).toBe(outraColuna(marca));
}

/** sort_order nulls last, created_at, id. */
const naOrdemDeHoje = (etapa: readonly AcaoDoBanco[]) => [...etapa].sort((a, b) => {
  if ((a.sort_order === null) !== (b.sort_order === null)) return a.sort_order === null ? 1 : -1;
  return (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.criada - b.criada || a.id.localeCompare(b.id);
});

/** coalesce(days_to_delivery, event_date - delivery_date). */
const prazo = (a: AcaoDoBanco) => a.days_to_delivery
  ?? (a.delivery_date ? Math.round((Date.parse(EVENTO) - Date.parse(a.delivery_date)) / DIA) : null);

/**
 * O que propagate_new_action faz numa etapa de um evento: a sequência final
 * (com 'NOVA' no lugar dela), o número da nova e as ações que são regravadas.
 */
function propagar(etapa: readonly AcaoDoBanco[], marca: Marca | null, novo: number | null) {
  const ordem = naOrdemDeHoje(etapa);
  if (outraColuna(marca)) {
    const fim = ordem.reduce((m, a) => Math.max(m, a.sort_order ?? 0), 0) + 10;
    return { sequencia: [...ordem.map((a) => a.id), 'NOVA'], numero: fim, regravadas: [] as string[] };
  }
  // etapa / visiveis / acima / _vaga.
  const visiveis = ordem.map((a, i) => ({ a, vaga: i + 1 })).filter((x) => !x.a.hidden);
  const acima = novo === null
    ? visiveis.length
    : visiveis.reduce((m, x, i) => {
      const d = prazo(x.a);
      return d !== null && d >= novo ? i + 1 : m;
    }, 0);
  const vaga = visiveis[acima]?.vaga ?? ordem.length + 1;
  // O update: quem está na vaga ou depois desce uma casa; só grava o que muda.
  const numeros = new Map<string, number>(
    ordem.map((a, i): [string, number] => [a.id, (i + 1 + (i + 1 >= vaga ? 1 : 0)) * 10]),
  );
  const regravadas = ordem.filter((a) => a.sort_order !== numeros.get(a.id)).map((a) => a.id);
  numeros.set('NOVA', vaga * 10);
  const sequencia = [...numeros.keys()].sort((x, y) => numeros.get(x)! - numeros.get(y)!);
  return { sequencia, numero: vaga * 10, regravadas };
}

/** Etapa de exemplo: prazos na ordem de hoje, numerada 10, 20, 30. */
const etapaDe = (...dias: Array<number | null>): AcaoDoBanco[] =>
  dias.map((d, i) => ({ id: `a${i + 1}`, sort_order: (i + 1) * 10, criada: i, days_to_delivery: d }));

/** Os prazos na sequência final, para ler o resultado como a tela mostra. */
const prazosNa = (etapa: readonly AcaoDoBanco[], sequencia: readonly string[], novo: number | null) =>
  sequencia.map((id) => (id === 'NOVA' ? novo : prazo(etapa.find((a) => a.id === id)!)));

/** O lugar da nova entre as visíveis é o mesmo de posicaoPelaEntrega (a tela). */
function confereComATela(etapa: readonly AcaoDoBanco[], sequencia: readonly string[], novo: number | null) {
  const visiveis = naOrdemDeHoje(etapa).filter((a) => !a.hidden);
  const naTela = sequencia.filter((id) => id === 'NOVA' || !etapa.find((a) => a.id === id)!.hidden);
  expect(naTela.indexOf('NOVA')).toBe(posicaoPelaEntrega(visiveis.map(prazo), novo));
}

describe('propagate_new_action: a conta sobre etapas de exemplo', () => {
  it('etapa em ordem de entrega continua em ordem (o print do dono)', () => {
    const etapa = etapaDe(50, 45, 20);
    const r = propagar(etapa, null, 30);
    expect(prazosNa(etapa, r.sequencia, 30)).toEqual([50, 45, 30, 20]);
    expect(r.numero).toBe(30);
    // Só a de 20 dias desce uma casa: as outras já estão no número certo.
    expect(r.regravadas).toEqual(['a3']);
    confereComATela(etapa, r.sequencia, 30);
  });

  it('empate: a nova fica depois das que vencem no mesmo dia', () => {
    const etapa = etapaDe(45, 30, 30, 10);
    const r = propagar(etapa, null, 30);
    expect(r.sequencia).toEqual(['a1', 'a2', 'a3', 'NOVA', 'a4']);
    confereComATela(etapa, r.sequencia, 30);
  });

  it('etapa fora de ordem também recebe a nova pelo prazo e o resto fica onde está', () => {
    const etapa = etapaDe(50, 10, 45, 5);
    const r = propagar(etapa, null, 30);
    // Antes ela ia para o fim (50, 10, 45, 5, 30).
    expect(prazosNa(etapa, r.sequencia, 30)).toEqual([50, 10, 45, 30, 5]);
    expect(r.regravadas).toEqual(['a4']);
    confereComATela(etapa, r.sequencia, 30);

    const outra = etapaDe(20, 50, 45, 10);
    const r2 = propagar(outra, null, 30);
    expect(prazosNa(outra, r2.sequencia, 30)).toEqual([20, 50, 45, 30, 10]);
    confereComATela(outra, r2.sequencia, 30);
  });

  it('a etapa arrumada pelo arrastar (marca sem coluna) não é exceção', () => {
    const etapa = etapaDe(50, 10, 45, 5);
    const arrastar: Marca = { coluna: null, direcao: null };
    confereComARegraDaTela(arrastar);
    const r = propagar(etapa, arrastar, 30);
    expect(prazosNa(etapa, r.sequencia, 30)).toEqual([50, 10, 45, 30, 5]);
    confereComATela(etapa, r.sequencia, 30);
  });

  it('seta em Entrega ou Data de entrega crescente é a própria ordem de entrega: entra pelo prazo', () => {
    const etapa = etapaDe(50, 45, 20);
    for (const coluna of [ENTREGA, DATA_DE_ENTREGA, 'dias', 'data']) {
      for (const direcao of ['asc', null] as const) {
        const marca: Marca = { coluna, direcao };
        confereComARegraDaTela(marca);
        const r = propagar(etapa, marca, 30);
        expect(prazosNa(etapa, r.sequencia, 30)).toEqual([50, 45, 30, 20]);
        confereComATela(etapa, r.sequencia, 30);
      }
    }
  });

  it('a exceção: etapa ordenada por outra coluna recebe a nova no fim e nada é regravado', () => {
    const etapa = etapaDe(50, 45, 20);
    const outras: Marca[] = [
      { coluna: O_QUE_FAZER, direcao: 'asc' },
      { coluna: STATUS, direcao: 'desc' },
      { coluna: ENTREGA, direcao: 'desc' },
      { coluna: DATA_DE_ENTREGA, direcao: 'desc' },
      // Coluna que não existe mais (apagada): foi uma escolha por outra coluna.
      { coluna: '00000000-0000-0000-0000-000000000000', direcao: 'asc' },
    ];
    for (const marca of outras) {
      confereComARegraDaTela(marca);
      const r = propagar(etapa, marca, 30);
      expect(prazosNa(etapa, r.sequencia, 30)).toEqual([50, 45, 20, 30]);
      expect(r.numero).toBe(40);
      expect(r.regravadas).toEqual([]);
    }
  });

  it('as ocultas não entram na pergunta, mas ficam na vaga delas', () => {
    // 50, (oculta de 10), 30: a nova de 40 entra entre a de 50 e a de 30.
    const etapa = etapaDe(50, 10, 30);
    etapa[1].hidden = true;
    const r = propagar(etapa, null, 40);
    expect(r.sequencia).toEqual(['a1', 'a2', 'NOVA', 'a3']);
    confereComATela(etapa, r.sequencia, 40);

    // Todas as visíveis vencem depois: a nova fica logo antes da primeira visível.
    const comOcultaNoTopo = etapaDe(5, 50);
    comOcultaNoTopo[0].hidden = true;
    const r2 = propagar(comOcultaNoTopo, null, 99);
    expect(r2.sequencia).toEqual(['a1', 'NOVA', 'a2']);
    confereComATela(comOcultaNoTopo, r2.sequencia, 99);

    // Uma oculta que venceria depois não puxa a nova para baixo dela.
    const ocultaNoFim = etapaDe(50, 30, 45);
    ocultaNoFim[2].hidden = true;
    const r3 = propagar(ocultaNoFim, null, 40);
    expect(prazosNa(ocultaNoFim, r3.sequencia, 40)).toEqual([50, 40, 30, 45]);
    confereComATela(ocultaNoFim, r3.sequencia, 40);
  });

  it('sem prazo fica no fim; a nova com prazo entra antes das sem prazo', () => {
    const etapa = etapaDe(50, null);
    const comPrazo = propagar(etapa, null, 20);
    expect(prazosNa(etapa, comPrazo.sequencia, 20)).toEqual([50, 20, null]);
    confereComATela(etapa, comPrazo.sequencia, 20);
    const semPrazo = propagar(etapa, null, null);
    expect(prazosNa(etapa, semPrazo.sequencia, null)).toEqual([50, null, null]);
    confereComATela(etapa, semPrazo.sequencia, null);
  });

  it('o prazo sai da data de entrega quando a ação não tem os dias', () => {
    const etapa: AcaoDoBanco[] = [
      { id: 'a1', sort_order: 10, criada: 0, days_to_delivery: null, delivery_date: '2026-11-05' }, // 50 dias antes
      { id: 'a2', sort_order: 20, criada: 1, days_to_delivery: null, delivery_date: '2026-12-05' }, // 20 dias antes
    ];
    const r = propagar(etapa, null, 30);
    expect(r.sequencia).toEqual(['a1', 'NOVA', 'a2']);
    confereComATela(etapa, r.sequencia, 30);
  });

  it('etapa que ainda não existe no evento: a nova nasce com 10', () => {
    const r = propagar([], null, 30);
    expect(r).toEqual({ sequencia: ['NOVA'], numero: 10, regravadas: [] });
    confereComATela([], r.sequencia, 30);
  });

  it('números antigos (sem número, repetidos) saem 10, 20, 30 na ordem de hoje', () => {
    const etapa: AcaoDoBanco[] = [
      { id: 'a1', sort_order: 10, criada: 0, days_to_delivery: 50 },
      { id: 'a2', sort_order: 10, criada: 1, days_to_delivery: 45 },
      { id: 'a3', sort_order: null, criada: 2, days_to_delivery: 20 },
    ];
    const r = propagar(etapa, null, 30);
    expect(r.sequencia).toEqual(['a1', 'a2', 'NOVA', 'a3']);
    expect(r.regravadas).toEqual(['a2', 'a3']);
    confereComATela(etapa, r.sequencia, 30);
  });
});

// ── A posição da etapa (category_order) que a cópia recebe ─────────────────

interface LinhaDoEvento { etapa: string; category_order: number | null }

const numerosDe = (linhas: readonly LinhaDoEvento[]) =>
  linhas.map((l) => l.category_order).filter((n): n is number => n !== null);

/** O trecho BLOCO: o category_order da cópia. */
function blocoDaCopia(evento: readonly LinhaDoEvento[], etapa: string): number | null {
  const daEtapa = evento.filter((l) => l.etapa === etapa);
  // A etapa existe: o max dela, nulo quando nenhuma linha tem número.
  if (daEtapa.length > 0) return numerosDe(daEtapa).length ? Math.max(...numerosDe(daEtapa)) : null;
  // Sem ação nenhuma, o bool_or é nulo e cai no max + 1.
  if (evento.length > 0 && evento.some((l) => l.category_order === null)) return null;
  return Math.max(0, ...numerosDe(evento)) + 1;
}

/** A versão de 20260915220000: o max nulo da etapa contava como etapa que não existe. */
function blocoDaCopiaAntes(evento: readonly LinhaDoEvento[], etapa: string): number {
  const daEtapa = numerosDe(evento.filter((l) => l.etapa === etapa));
  return daEtapa.length ? Math.max(...daEtapa) : Math.max(0, ...numerosDe(evento)) + 1;
}

/** ordemDoBloco da tela do evento: o menor número da etapa; sem número, o fim. */
const ordemDoBloco = (evento: readonly LinhaDoEvento[], etapa: string) =>
  Math.min(Number.POSITIVE_INFINITY, ...numerosDe(evento.filter((l) => l.etapa === etapa)));

const eventoDe = (...etapas: Array<[string, number | null]>): LinhaDoEvento[] =>
  etapas.flatMap(([etapa, n]) => [{ etapa, category_order: n }, { etapa, category_order: n }]);

const comACopia = (evento: readonly LinhaDoEvento[], etapa: string): LinhaDoEvento[] =>
  [...evento, { etapa, category_order: blocoDaCopia(evento, etapa) }];

describe('propagate_new_action: a posição da etapa', () => {
  it('evento todo sem número (os Natal de 01/12/2026): a etapa não pula para o topo', () => {
    const evento = eventoDe(['Comercial', null], ['Produção de fotos', null], ['Pós-evento', null]);
    expect(blocoDaCopia(evento, 'Produção de fotos')).toBeNull();
    const depois = comACopia(evento, 'Produção de fotos');
    for (const etapa of ['Comercial', 'Produção de fotos', 'Pós-evento']) {
      expect(ordemDoBloco(depois, etapa)).toBe(ordemDoBloco(evento, etapa));
    }
    // Antes: a cópia ganhava 1 e a etapa passava na frente de todas.
    expect(blocoDaCopiaAntes(evento, 'Produção de fotos')).toBe(1);
  });

  it('evento numerado: a etapa guarda o número dela; a etapa nova vem depois da última', () => {
    const evento = eventoDe(['Comercial', 1], ['Produção de fotos', 2], ['Pós-evento', 3]);
    expect(blocoDaCopia(evento, 'Produção de fotos')).toBe(2);
    expect(blocoDaCopia(evento, 'Etapa nova')).toBe(4);
    // Aqui nada muda em relação à versão de antes.
    expect(blocoDaCopiaAntes(evento, 'Produção de fotos')).toBe(2);
    expect(blocoDaCopiaAntes(evento, 'Etapa nova')).toBe(4);
  });

  it('evento com etapa sem número: ela fica no fim com as outras sem número; a etapa nova também', () => {
    const evento = eventoDe(['Comercial', 1], ['Produção de fotos', null], ['Pós-evento', null]);
    expect(blocoDaCopia(evento, 'Comercial')).toBe(1);
    expect(blocoDaCopia(evento, 'Produção de fotos')).toBeNull();
    expect(ordemDoBloco(comACopia(evento, 'Produção de fotos'), 'Produção de fotos')).toBe(Number.POSITIVE_INFINITY);
    // A etapa nova não passa na frente das que já existem.
    expect(blocoDaCopia(evento, 'Etapa nova')).toBeNull();
    const comANova = comACopia(evento, 'Etapa nova');
    for (const etapa of ['Comercial', 'Produção de fotos', 'Pós-evento']) {
      expect(ordemDoBloco(comANova, 'Etapa nova')).toBeGreaterThanOrEqual(ordemDoBloco(evento, etapa));
    }
    // Antes: as duas ganhavam 2 e subiam acima das etapas sem número.
    expect(blocoDaCopiaAntes(evento, 'Produção de fotos')).toBe(2);
    expect(blocoDaCopiaAntes(evento, 'Etapa nova')).toBe(2);
  });

  it('etapa com parte das linhas numerada guarda o maior número dela', () => {
    const evento: LinhaDoEvento[] = [
      { etapa: 'Comercial', category_order: 1 },
      { etapa: 'Produção de fotos', category_order: null },
      { etapa: 'Produção de fotos', category_order: 2 },
    ];
    expect(blocoDaCopia(evento, 'Produção de fotos')).toBe(2);
  });

  it('evento sem ação nenhuma: a etapa nasce com 1', () => {
    expect(blocoDaCopia([], 'Comercial')).toBe(1);
  });
});
