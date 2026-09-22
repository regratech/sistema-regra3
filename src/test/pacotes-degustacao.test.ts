// Pacotes de Degustação (individual e coletiva): o checklist da planilha do
// método carregado nas Ações padrão, com "Função" e "Quando" já preenchidos.
//
// Decisões do dono de 22/09/2026: dois pacotes, valores que já nascem
// preenchidos (e que o buffet pode trocar), prazo com data depois da
// degustação para o pós, alinhamento de 10 minutos como etapa, ações travadas.
//
// Aqui se prova, sem banco:
//   1. a migração 20260922120000 é coerente consigo mesma: toda Função e todo
//      Quando existem na lista da coluna, o prazo bate com o Quando, as etapas
//      são contínuas e o texto segue as regras de escrita;
//   2. o gatilho que copia o padrão deixa o valor da própria ação ganhar;
//   3. `comValor`, que grava o padrão na tela, tira a chave quando esvazia.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { colunaObrigatoria, comValor, type ColunaPersonalizada } from '@/lib/colunas-store';
import { EVENT_CATEGORIES } from '@/lib/types';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');

const MIGRACAO = 'supabase/migrations/20260922120000_pacotes_degustacao.sql';
const sql = ler(MIGRACAO);

type Pacote = 'Degustação individual' | 'Degustação coletiva';
const PACOTES: Pacote[] = ['Degustação individual', 'Degustação coletiva'];

type Linha = { sub: Pacote; ordem: number; etapa: string; texto: string; dias: number; funcao: string; quando: string };
const linhas: Linha[] = [...sql.matchAll(
  /^\s*\('(Degustação (?:individual|coletiva))',\s*(\d+), '([^']*)', '([^']*)', (-?\d+), '([^']*)', '([^']*)'\),?$/gm,
)].map((m) => ({
  sub: m[1] as Pacote, ordem: Number(m[2]), etapa: m[3], texto: m[4], dias: Number(m[5]), funcao: m[6], quando: m[7],
}));
const doPacote = (p: Pacote) => linhas.filter((l) => l.sub === p);

type Coluna = { id: string; label: string; tipo: string; opcoes: string[]; sub: Pacote };
const colunas: Coluna[] = [...sql.matchAll(
  /\('([0-9a-f-]{36})', '([^']+)', '(dropdown|texto)',\s*(?:array\[([^\]]*)\]|'\{\}'),[\s\S]*?'relacionamento', '(Degustação (?:individual|coletiva))'\)/g,
)].map((m) => ({
  id: m[1], label: m[2], tipo: m[3],
  opcoes: [...(m[4] ?? '').matchAll(/'([^']*)'/g)].map((o) => o[1]),
  sub: m[5] as Pacote,
}));
const coluna = (p: Pacote, label: string) => {
  const c = colunas.find((x) => x.sub === p && x.label === label);
  expect(c, `${p} / ${label}`).toBeDefined();
  return c!;
};

// A tabela de prazo que o dono escolheu (dias ANTES; negativo = depois).
const DIAS_DO_QUANDO: Record<string, number> = {
  'Com antecedência': 30,
  'Na confirmação': 7,
  'Antes da degustação': 2,
  'Antes do evento': 2,
  '1 dia antes': 1,
  'Antes da chegada': 0,
  'Antes da abertura': 0,
  'Na chegada': 0,
  'Início': 0,
  'Durante': 0,
  'Durante/final': 0,
  'Final': 0,
  'Até 24h': -1,
  'Até 5 dias': -5,
  'Após o evento': -7,
};

const ETAPAS: Record<Pacote, string[]> = {
  'Degustação individual': [
    'Preparação comercial', 'Alinhamento da equipe', 'Preparação da experiência',
    'Alinhamento pré-degustação (10 minutos)', 'Atendimento', 'Conversão', 'Pós-degustação',
  ],
  'Degustação coletiva': [
    'Planejamento', 'Inscrição e confirmação', 'Preparação comercial', 'Preparação operacional',
    'Alinhamento comercial', 'Alinhamento pré-degustação (10 minutos)', 'Recepção', 'Atendimento',
    'Conversão', 'Pós-evento',
  ],
};

describe('migração 20260922120000: o arquivo', () => {
  it('os pares de $$ fecham, não há travessão e a espera por trava vem antes da primeira DDL', () => {
    expect((sql.match(/\$\$/g) ?? []).length % 2).toBe(0);
    expect(sql).not.toContain('—');
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create) /m));
    expect(sql).not.toMatch(/^drop (table|function|schema)/im);
  });

  it('guarda cópia antes de mexer e só insere o que ainda não existe', () => {
    expect(sql.indexOf('__antes_degustacao')).toBeLessThan(sql.indexOf('update calendario.action_templates'));
    expect(sql).toMatch(/where not exists \(\s*select 1 from calendario\.action_templates t/);
    expect(sql).toContain('on conflict (id) do nothing');
    expect(sql).toContain('on conflict (category_key, name) do nothing');
  });
});

describe('migração 20260922120000: o conteúdo dos pacotes', () => {
  it('30 ações na individual e 38 na coletiva (a planilha mais as 8 perguntas do alinhamento)', () => {
    expect(doPacote('Degustação individual')).toHaveLength(30);
    expect(doPacote('Degustação coletiva')).toHaveLength(38);
  });

  it.each(PACOTES)('%s: ordem 1..N sem buraco e etapas contínuas, na ordem da planilha', (p) => {
    const ls = doPacote(p);
    expect(ls.map((l) => l.ordem)).toEqual(ls.map((_, i) => i + 1));
    // A ordem do bloco é a da primeira aparição: etapa intercalada embaralharia.
    const sequencia = ls.map((l) => l.etapa).filter((e, i, a) => i === 0 || a[i - 1] !== e);
    expect(sequencia).toEqual(ETAPAS[p]);
  });

  it.each(PACOTES)('%s: etapa e texto não se repetem (o gatilho casa pelo texto)', (p) => {
    const chaves = doPacote(p).map((l) => `${l.etapa}|${l.texto}`);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it('o texto segue as regras de escrita e cabe nos campos da tela', () => {
    for (const l of linhas) {
      expect(l.texto, l.texto).not.toMatch(/\.$/);
      expect(l.texto, l.texto).not.toContain(', e ');
      expect(l.texto, l.texto).not.toMatch(/\s{2}/);
      expect(l.texto.length, l.texto).toBeLessThanOrEqual(200);
      expect(l.etapa.length, l.etapa).toBeLessThanOrEqual(80);
      // Maiúscula só na primeira palavra (siglas como CRM e QR ficam).
      expect(l.funcao.slice(1), l.funcao).not.toMatch(/[a-zà-ú][ +/]+[A-ZÀ-Ú][a-zà-ú]/);
    }
  });

  it.each(PACOTES)('%s: toda Função e todo Quando estão na lista da coluna', (p) => {
    const funcao = coluna(p, 'Função');
    const quando = coluna(p, 'Quando');
    expect(funcao.tipo).toBe('dropdown');
    expect(quando.tipo).toBe('dropdown');
    for (const l of doPacote(p)) {
      expect(funcao.opcoes, l.texto).toContain(l.funcao);
      expect(quando.opcoes, l.texto).toContain(l.quando);
    }
  });

  it('o prazo de cada ação é o da tabela escolhida para o Quando', () => {
    for (const l of linhas) {
      expect(DIAS_DO_QUANDO[l.quando], `${l.quando} (${l.texto})`).toBe(l.dias);
    }
  });

  it.each(PACOTES)('%s: o padrão aponta para as colunas do próprio pacote', (p) => {
    const m = sql.match(new RegExp(`\\('${p}',\\s*'([0-9a-f-]{36})', '([0-9a-f-]{36})'\\)`));
    expect(m).not.toBeNull();
    expect(m![1]).toBe(coluna(p, 'Função').id);
    expect(m![2]).toBe(coluna(p, 'Quando').id);
    expect(coluna(p, 'Resultado / próximo passo').tipo).toBe('texto');
  });

  it('só o Resultado é opcional no formulário de nova ação', () => {
    expect(sql).toContain('add column if not exists obrigatoria boolean not null default true');
    const obrigatoria = (label: string) => [...sql.matchAll(
      new RegExp(`'${label.replace(/[/]/g, '\\/')}', '(?:dropdown|texto)',[\\s\\S]*?'campanha', '\\{\\}', true, \\d+, (true|false),`, 'g'),
    )].map((m) => m[1]);
    expect(obrigatoria('Função')).toEqual(['true', 'true']);
    expect(obrigatoria('Quando')).toEqual(['true', 'true']);
    expect(obrigatoria('Resultado / próximo passo')).toEqual(['false', 'false']);
  });

  it('os 6 ids de coluna são diferentes', () => {
    expect(colunas).toHaveLength(6);
    expect(new Set(colunas.map((c) => c.id)).size).toBe(6);
  });

  it('as ações nascem travadas', () => {
    expect(sql).toMatch(/m\.ordem, false, false, jsonb_build_object\(c\.funcao_id, m\.funcao, c\.quando_id, m\.quando\)/);
  });
});

describe('gatilho actions_valores_do_pacote', () => {
  const corpo = sql.slice(
    sql.indexOf('create or replace function calendario.acao_valores_do_pacote()'),
    sql.indexOf('create or replace trigger actions_valores_do_pacote'),
  );

  it('roda antes do insert, com search_path fixo e sem virar RPC', () => {
    expect(corpo).toContain('security definer');
    expect(corpo).toContain("set search_path to 'calendario', 'public'");
    expect(sql).toMatch(/before insert on calendario\.actions\s+for each row execute function calendario\.acao_valores_do_pacote\(\)/);
    expect(sql).toContain('revoke execute on function calendario.acao_valores_do_pacote() from public, anon, authenticated;');
  });

  it('casa pelo pacote do evento, etapa e texto, e o valor da própria ação ganha do padrão', () => {
    expect(corpo).toContain('t.event_category = e.event_category');
    expect(corpo).toContain('t.event_subcategory = e.event_subcategory');
    expect(corpo).toContain('t.category_key = new.category_key');
    expect(corpo).toContain('t.what_to_do = new.what_to_do');
    // jsonb `||`: a chave repetida fica com o valor da DIREITA.
    expect(corpo).toContain("new.campos_extras := _padrao || coalesce(new.campos_extras, '{}'::jsonb);");
  });
});

describe('comValor: o padrão gravado na aba Ações padrão', () => {
  it('põe e troca o valor da coluna sem mexer nas outras', () => {
    expect(comValor({ a: 'Chef' }, 'b', 'Final')).toEqual({ a: 'Chef', b: 'Final' });
    expect(comValor({ a: 'Chef' }, 'a', 'Vendedor')).toEqual({ a: 'Vendedor' });
  });

  it('esvaziar tira a chave, em vez de gravar nulo', () => {
    expect(comValor({ a: 'Chef', b: 'Final' }, 'a', null)).toEqual({ b: 'Final' });
    expect(comValor({ a: 'x' }, 'a', '   ')).toEqual({});
    expect(comValor(undefined, 'a', undefined)).toEqual({});
  });

  it('falso e zero são valores, não vazio', () => {
    expect(comValor({}, 'a', false)).toEqual({ a: false });
    expect(comValor({}, 'a', 0)).toEqual({ a: 0 });
  });

  it('não altera o objeto de entrada', () => {
    const antes = { a: 'Chef' };
    comValor(antes, 'a', null);
    expect(antes).toEqual({ a: 'Chef' });
  });
});

describe('colunaObrigatoria: quem o formulário de nova ação exige', () => {
  const base = { sistema: false, chave: null } as unknown as ColunaPersonalizada;
  it('sem a marca (colunas antigas) continua exigida', () => {
    expect(colunaObrigatoria(base)).toBe(true);
    expect(colunaObrigatoria({ ...base, obrigatoria: true })).toBe(true);
  });
  it('marcada como não obrigatória, não é exigida', () => {
    expect(colunaObrigatoria({ ...base, obrigatoria: false })).toBe(false);
  });
  it('nativa é sempre exigida, com ou sem a marca', () => {
    expect(colunaObrigatoria({ ...base, sistema: true, obrigatoria: false })).toBe(true);
  });
});

describe('categorias de reserva (antes do banco carregar)', () => {
  it('relacionamento já mostra os dois pacotes de degustação', () => {
    expect(EVENT_CATEGORIES.relacionamento.subcategories).toEqual(
      expect.arrayContaining(['Degustação individual', 'Degustação coletiva']),
    );
    expect(EVENT_CATEGORIES.relacionamento.subcategories).not.toContain('Degustação');
  });
});
