// Biblioteca da Regra 3 para os buffets (30/11/2026): o contrato da migração das funções que copiam da
// biblioteca, trazem a mudança, mantêm o do buffet e gravam a foto copiada.
// Lê o SQL como texto e confere que as regras combinadas estão lá; não toca em banco.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const NOME = '20261130120000_biblioteca_para_os_buffets.sql';
const sql = ler(`supabase/migrations/${NOME}`);
const rollback = ler(`supabase/migrations/ROLLBACK-${NOME}`);
const normal = (s: string) => s.replace(/\s+/g, ' ');
// O SQL que roda, sem os comentários (as conferências à mão ficam de fora).
const semComentario = (s: string) => s.replace(/--[^\n]*/g, '');
const exec = semComentario(sql);
const tudo = normal(exec);
const trecho = (de: string, ate: string, em: string = exec) => {
  const i = em.indexOf(de);
  const f = em.indexOf(ate, i + de.length);
  expect(i, de).toBeGreaterThan(-1);
  expect(f, ate).toBeGreaterThan(i);
  return em.slice(i, f);
};
// O corpo inteiro de uma função, do create ao fim do $$.
const funcao = (nome: string) => normal(trecho(`create or replace function public.${nome}(`, '$$;', exec));
// Um bloco do corpo de cad_trazer_mudanca, de um tipo até o seguinte.
const trazer = () => funcao('cad_trazer_mudanca');
const ramo = (de: string, ate: string) => {
  const t = trazer();
  const i = t.indexOf(de);
  const f = t.indexOf(ate, i + de.length);
  expect(i, de).toBeGreaterThan(-1);
  expect(f, ate).toBeGreaterThan(i);
  return t.slice(i, f);
};
// Um update inteiro, do "update public.<tabela> m set" ao ";".
const updateDe = (em: string, tabela: string) => {
  const de = `update public.${tabela} m set`;
  const i = em.indexOf(de);
  expect(i, de).toBeGreaterThan(-1);
  return em.slice(i, em.indexOf(';', i));
};

const FUNCOES = [
  ['cad_copiar_da_biblioteca', 'p_itens uuid[], p_fichas uuid[], p_acervo uuid[]', 'uuid[], uuid[], uuid[]', 'jsonb'],
  ['cad_trazer_mudanca', 'p_tipo text, p_id uuid, p_usar_custo boolean default false', 'text, uuid, boolean', 'jsonb'],
  ['cad_manter_o_meu', 'p_tipo text, p_ids uuid[]', 'text, uuid[]', 'integer'],
  ['cad_usar_foto_copiada', 'p_id uuid, p_caminho text', 'uuid, text', 'void'],
] as const;

describe('a migração da biblioteca para os buffets', () => {
  it('trava de espera, pré-requisitos e o aviso de rodar numa transação só', () => {
    expect(sql).toContain("set local lock_timeout = '5s';");
    const cabecalho = sql.slice(0, sql.indexOf('set local lock_timeout'));
    expect(normal(cabecalho)).toContain('Aplicar o arquivo inteiro numa transação só');
    const pre = trecho('do $pre$', '$pre$;');
    for (const p of [
      'private.empresa_produtos()', 'private.pode_editar_crm()', "to_regprocedure('private.e_admin()') is null",
      "to_regclass('public.cad_item')", "to_regclass('public.cad_ficha')",
      "to_regclass('public.cad_ficha_componente')", "to_regclass('public.cad_acervo')",
    ]) expect(pre, p).toContain(p);
  });

  it('um buffet tem no máximo uma cópia de cada registro da biblioteca (índice único por buffet e origem)', () => {
    for (const t of ['cad_item', 'cad_ficha', 'cad_acervo']) {
      expect(tudo, t).toMatch(
        new RegExp(
          `create unique index if not exists \\w+ on public\\.${t} \\(empresa_id, origem_id\\) where empresa_id is not null and origem_id is not null;`,
        ),
      );
    }
    // antes de criar, recusa com mensagem clara se já houver cópia repetida
    const pre = normal(trecho('do $pre$', '$pre$;'));
    expect(pre).toContain('having count(*) > 1');
  });

  it('as 4 funções: plpgsql, com a permissão de quem chama, só para usuário logado', () => {
    for (const [nome, args, assinatura, volta] of FUNCOES) {
      const fn = funcao(nome);
      expect(fn, nome).toContain(`create or replace function public.${nome}(${args}) returns ${volta}`);
      expect(fn, nome).toContain("language plpgsql security invoker set search_path to 'public'");
      expect(fn, nome).not.toContain('security definer');
      expect(tudo, nome).toContain(`revoke execute on function public.${nome}(${assinatura}) from public, anon;`);
      expect(tudo, nome).toContain(`grant execute on function public.${nome}(${assinatura}) to authenticated;`);
    }
  });

  it('o admin da Regra 3 (que tem empresa) é recusado de propósito nas 4 funções, logo depois de achar a empresa', () => {
    const recusa: Record<string, string> = {
      cad_copiar_da_biblioteca: 'Só um buffet copia da biblioteca.',
      cad_trazer_mudanca: 'Só um buffet traz a mudança da biblioteca.',
      cad_manter_o_meu: 'Só um buffet marca o aviso como visto.',
      cad_usar_foto_copiada: 'Só um buffet usa a foto copiada.',
    };
    for (const [nome] of FUNCOES) {
      const fn = funcao(nome);
      expect(fn, nome).toContain('private.e_admin()');
      expect(fn, nome).toContain(
        `v_empresa := private.empresa_produtos(); if v_empresa is null or coalesce(private.e_admin(), false) then raise exception '${recusa[nome]}' using errcode = 'insufficient_privilege';`,
      );
    }
  });

  describe('cad_copiar_da_biblioteca', () => {
    const fn = () => funcao('cad_copiar_da_biblioteca');
    const corpo = () => fn().slice(fn().indexOf(' begin '));

    it('só buffet copia, e um de cada vez por buffet', () => {
      expect(corpo().trimStart().startsWith('begin v_empresa := private.empresa_produtos();')).toBe(true);
      expect(fn()).toContain(
        "if v_empresa is null or coalesce(private.e_admin(), false) then raise exception 'Só um buffet copia da biblioteca.'",
      );
      expect(fn()).toContain("perform pg_advisory_xact_lock(hashtext('cad_biblioteca:' || v_empresa::text));");
    });

    it('acha os preparos de dentro dos preparos com with recursive', () => {
      const arvore = trecho('with recursive arvore', 'into v_arvore', semComentario(sql));
      expect(normal(arvore)).toContain('join public.cad_ficha_componente c on c.ficha_id = a.id');
      expect(normal(arvore)).toContain('c.preparo_id is not null');
      // os mais fundos primeiro
      expect(normal(arvore)).toContain('order by t.nivel desc');
    });

    it('reaproveita pela origem: insere com on conflict … do nothing nas três tabelas', () => {
      const conflito = 'on conflict (empresa_id, origem_id) where empresa_id is not null and origem_id is not null do nothing';
      const n = fn().split(conflito).length - 1;
      // itens; preparos que vêm junto; fichas pedidas; acervo
      expect(n).toBe(4);
      expect(fn()).toContain('insert into public.cad_item (');
      expect(fn()).toContain('insert into public.cad_ficha (');
      expect(fn()).toContain('insert into public.cad_acervo (');
      expect(fn()).toContain('insert into public.cad_ficha_componente (');
    });

    it('a ordem: itens, preparos, fichas pedidas, componentes, acervo', () => {
      const f = fn();
      const pos = [
        f.indexOf('insert into public.cad_item ('),
        f.indexOf('from unnest(v_junto_fichas)'),
        f.indexOf('from unnest(v_fichas)'),
        f.indexOf('insert into public.cad_ficha_componente ('),
        f.indexOf('insert into public.cad_acervo ('),
      ];
      for (const p of pos) expect(p).toBeGreaterThan(-1);
      expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    });

    it('os componentes apontam para as cópias do buffet, nunca para a biblioteca', () => {
      const comp = normal(trecho('insert into public.cad_ficha_componente (', ';', semComentario(sql)));
      expect(comp).toContain('left join public.cad_item mi on mi.empresa_id = v_empresa and mi.origem_id = c.item_id');
      expect(comp).toContain('left join public.cad_ficha mp on mp.empresa_id = v_empresa and mp.origem_id = c.preparo_id');
      expect(comp).toContain('select nf.id, c.ordem, mi.id, mp.id, c.quantidade, c.unidade');
      // só nas fichas que nasceram agora: a cópia que o buffet já tinha não muda
      expect(comp).toContain('where nf.id = any(v_fichas_novas)');
    });

    it('preço da biblioteca conta como preço de base, só onde há preço', () => {
      const item = normal(trecho('insert into public.cad_item (', 'returning', semComentario(sql)));
      expect(item).toContain(
        "case when b.preco_embalagem is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end",
      );
      expect(item).toContain('case when b.preco_embalagem is null then null else coalesce(b.preco_base_data, current_date) end');
      const acervo = normal(trecho('insert into public.cad_acervo (', 'returning', semComentario(sql)));
      expect(acervo).toContain("case when b.preco_compra is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end");
      expect(acervo).toContain('case when b.preco_compra is null then null else coalesce(b.preco_base_data, current_date) end');
    });

    it('a cópia leva os campos copiáveis, com a origem e a versão; nada de observações, legado e fornecedores', () => {
      const item = normal(trecho('insert into public.cad_item (', 'returning', semComentario(sql)));
      for (const c of [
        'tipo', 'codigo', 'nome', 'categoria', 'subcategoria', 'unidade', 'fc', 'tipo_embalagem', 'preco_embalagem',
        'quantidade_embalagem', 'marca', 'codigo_barras',
      ]) expect(item, c).toContain(`b.${c},`);
      expect(item).toContain('true, b.id, b.versao');
      const ficha = normal(trecho('insert into public.cad_ficha (', 'returning', semComentario(sql)));
      for (const c of [
        'tipo', 'nome', 'categoria', 'descricao', 'rendimento_quantidade', 'rendimento_unidade', 'porcao_quantidade',
        'fator_correcao', 'passos', 'estimada', 'custo_informado',
      ]) expect(ficha, c).toContain(`b.${c},`);
      for (const bloco of [item, ficha]) {
        expect(bloco).not.toContain('observacoes');
        expect(bloco).not.toContain('legado');
      }
      expect(fn()).not.toContain('legado_');
      expect(fn()).not.toContain('cad_item_fornecedor');
    });

    it('no acervo: a quantidade, a foto e as observações vêm vazias; o fator de locação vem como ponto de partida', () => {
      const acervo = normal(trecho('insert into public.cad_acervo (', 'returning', semComentario(sql)));
      const colunas = acervo.slice(0, acervo.indexOf(')'));
      for (const c of ['quantidade', 'foto_caminho', 'observacoes']) expect(colunas, c).not.toContain(c);
      for (const c of ['b.quantidade', 'b.foto_caminho', 'b.observacoes']) expect(acervo, c).not.toContain(c);
      expect(acervo).toContain('b.fator_locacao_pct,');
      // a foto da biblioteca volta para o navegador copiar
      expect(fn()).toContain("jsonb_build_object('id', n.id, 'foto_da_biblioteca', b.foto_caminho)");
    });

    it('devolve copiados, ja_tinha, junto e os materiais novos', () => {
      expect(fn()).toContain(
        "return jsonb_build_object('copiados', v_copiados, 'ja_tinha', v_ja_tinha, 'junto', v_junto, 'acervo', v_acervo);",
      );
    });

    it('só aceita registros da biblioteca', () => {
      expect(fn()).toContain('b.empresa_id is null');
      expect(fn()).toContain("'Algum item escolhido não está na biblioteca da Regra 3.'");
    });
  });

  describe('cad_trazer_mudanca', () => {
    it('só quando a biblioteca tem versão nova, e grava a versão dela', () => {
      const t = trazer();
      expect(t).toContain('b.versao > m.origem_versao');
      for (const tabela of ['cad_item', 'cad_ficha', 'cad_acervo']) {
        expect(updateDe(t, tabela), tabela).toContain('origem_versao = b.versao');
      }
      expect(t).toContain('pg_advisory_xact_lock');
    });

    it('só nas linhas do buffet de quem chama, com a origem ainda na biblioteca', () => {
      const t = trazer();
      expect(t).toContain('where m.id = p_id and m.empresa_id = v_empresa');
      expect(t).toContain('b.id = m.origem_id and b.empresa_id is null');
      expect(t).toContain("'Item não encontrado ou sem permissão.'");
      expect(t).toContain("'Ficha não encontrada ou sem permissão.'");
      expect(t).toContain("'Material não encontrado ou sem permissão.'");
      expect(t).toContain("'Tipo inválido: use item, ficha ou acervo.'");
    });

    it('nunca traz observações, ativo nem fornecedores', () => {
      const t = trazer();
      for (const tabela of ['cad_item', 'cad_ficha', 'cad_acervo']) {
        const u = updateDe(t, tabela);
        expect(u, tabela).not.toContain('observacoes');
        expect(u, tabela).not.toMatch(/\bativo\b/);
        expect(u, tabela).not.toContain('legado');
      }
      expect(t).not.toContain('cad_item_fornecedor');
    });

    it('item: o bloco de custo só vem com preço de base, sem preço, ou com "Usar o da Regra 3"', () => {
      const r = ramo("if p_tipo = 'item' then", "elsif p_tipo = 'ficha' then");
      expect(r).toContain('(p_usar_custo or m.preco_base_fonte is not null or m.preco_embalagem is null)');
      const u = updateDe(r, 'cad_item');
      for (const c of ['preco_embalagem', 'quantidade_embalagem', 'tipo_embalagem', 'unidade']) {
        expect(u, c).toContain(`${c} = case when v_custo then b.${c} else m.${c} end`);
      }
      expect(u).toContain(
        "preco_base_fonte = case when not v_custo then m.preco_base_fonte when b.preco_embalagem is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end",
      );
      expect(u).toContain(
        'preco_base_data = case when not v_custo then m.preco_base_data when b.preco_embalagem is null then null else coalesce(b.preco_base_data, current_date) end',
      );
      for (const c of ['tipo', 'codigo', 'nome', 'categoria', 'subcategoria', 'fc', 'marca', 'codigo_barras']) {
        expect(u, c).toContain(`${c} = b.${c},`);
      }
    });

    it('ficha: os campos e os componentes como um bloco, trocados para as cópias do buffet', () => {
      const r = ramo("elsif p_tipo = 'ficha' then", "elsif p_tipo = 'acervo' then");
      const u = updateDe(r, 'cad_ficha');
      for (const c of [
        'tipo', 'nome', 'categoria', 'descricao', 'rendimento_quantidade', 'rendimento_unidade', 'porcao_quantidade',
        'fator_correcao', 'passos', 'estimada', 'custo_informado',
      ]) expect(u, c).toContain(`${c} = b.${c},`);
      // copia o que faltar (preparos dentro de preparos inclusive), antes de regravar
      const copia = r.indexOf('perform public.cad_copiar_da_biblioteca(');
      const apaga = r.indexOf('delete from public.cad_ficha_componente where ficha_id = p_id;');
      const insere = r.indexOf('insert into public.cad_ficha_componente (');
      expect(copia).toBeGreaterThan(-1);
      expect(apaga).toBeGreaterThan(copia);
      expect(insere).toBeGreaterThan(apaga);
      expect(r).toContain('left join public.cad_item mi on mi.empresa_id = v_empresa and mi.origem_id = c.item_id');
      expect(r).toContain('left join public.cad_ficha mp on mp.empresa_id = v_empresa and mp.origem_id = c.preparo_id');
      expect(r).toContain('where c.ficha_id = v_origem');
    });

    it('acervo: nunca a quantidade nem o fator de locação; custo só com preço de base, sem preço, ou "Usar"', () => {
      const r = ramo("elsif p_tipo = 'acervo' then", "else raise exception 'Tipo inválido");
      const u = updateDe(r, 'cad_acervo');
      expect(u).not.toContain('quantidade');
      expect(u).not.toContain('fator_locacao_pct');
      expect(r).toContain('(p_usar_custo or m.preco_base_fonte is not null or m.preco_compra is null)');
      expect(u).toContain('preco_compra = case when v_custo then b.preco_compra else m.preco_compra end');
      expect(u).toContain(
        "preco_base_fonte = case when not v_custo then m.preco_base_fonte when b.preco_compra is null then null else coalesce(b.preco_base_fonte, 'Regra 3') end",
      );
      for (const c of ['nome', 'subcategoria', 'cor', 'material', 'medidas', 'diametro_cm', 'volume_l']) {
        expect(u, c).toContain(`${c} = b.${c},`);
      }
    });

    it('acervo: a foto só vem se a do buffet veio da Regra 3 (nula ou começa com r3-), e a tela copia', () => {
      const r = ramo("elsif p_tipo = 'acervo' then", "else raise exception 'Tipo inválido");
      expect(r).toContain("v_base_meu := regexp_replace(coalesce(v_foto_meu, ''), '^.*/', '');");
      expect(r).toContain("if v_foto_meu is null or starts_with(v_base_meu, 'r3-') then");
      expect(r).toContain("'r3-' || regexp_replace(v_foto_bib, '^.*/', '') <> v_base_meu");
      // a foto nova não é gravada aqui: o navegador copia o arquivo e chama cad_usar_foto_copiada
      const u = updateDe(r, 'cad_acervo');
      expect(u).toContain('foto_caminho = case when v_apagar_foto then null else m.foto_caminho end');
      expect(u).not.toContain('b.foto_caminho');
      expect(trazer()).toContain("return jsonb_build_object('foto_da_biblioteca', v_foto_nova, 'foto_antiga', v_foto_antiga);");
    });
  });

  describe('cad_manter_o_meu', () => {
    it('só grava a versão da biblioteca nas linhas do buffet e conta quantas marcou', () => {
      const fn = funcao('cad_manter_o_meu');
      for (const tabela of ['cad_item', 'cad_ficha', 'cad_acervo']) {
        const u = updateDe(fn, tabela);
        expect(u, tabela).toContain(`update public.${tabela} m set origem_versao = b.versao from public.${tabela} b`);
        expect(u, tabela).toContain('m.id = any(p_ids) and m.empresa_id = v_empresa');
        expect(u, tabela).toContain('b.versao > m.origem_versao');
        // nada além da versão muda
        expect(u.split(' set ')[1].split(' from ')[0].trim(), tabela).toBe('origem_versao = b.versao');
      }
      expect(fn).toContain('get diagnostics v_n = row_count;');
      expect(fn).toContain('return v_n;');
    });
  });

  describe('cad_usar_foto_copiada', () => {
    it('grava o caminho só no material do buffet e só da pasta dele', () => {
      const fn = funcao('cad_usar_foto_copiada');
      expect(fn).toContain('update public.cad_acervo set foto_caminho = p_caminho where id = p_id and empresa_id = v_empresa;');
      expect(fn).toContain("split_part(p_caminho, '/', 1) <> v_empresa::text");
      expect(fn).toContain("'Material não encontrado ou sem permissão.'");
    });
  });

  it('avisa o PostgREST e não muda nada do que já existe', () => {
    expect(sql).toContain("notify pgrst, 'reload schema';");
    expect(exec).not.toMatch(/\balter\s+table/i);
    expect(exec).not.toMatch(/\bdrop\s+(table|column|trigger|policy)/i);
    expect(exec).not.toMatch(/\btruncate\b/i);
    expect(exec).not.toMatch(/create or replace function private\./i);
    expect(exec).not.toMatch(/create (or replace )?trigger/i);
    expect(exec).not.toMatch(/create policy/i);
    expect(exec.match(/create or replace function /g)).toHaveLength(4);
  });

  it('fecha com a conferência para rodar à mão', () => {
    expect(sql).toContain('-- Conferência (rodar à mão):');
    expect(sql).toContain('pg_indexes');
  });
});

describe('o ROLLBACK da biblioteca para os buffets', () => {
  const execR = semComentario(rollback);
  const tudoR = normal(execR);

  it('não apaga dado: só tira as funções e os índices', () => {
    expect(rollback).not.toContain('APAGA DADO');
    expect(rollback).toContain("set local lock_timeout = '5s';");
    for (const [nome, , assinatura] of FUNCOES) {
      expect(tudoR, nome).toContain(`drop function if exists public.${nome}(${assinatura});`);
    }
    expect(tudoR.match(/drop index if exists public\.\w+;/g)).toHaveLength(3);
    expect(rollback).toContain("notify pgrst, 'reload schema';");
  });

  it('não encosta em tabela nem em dado', () => {
    expect(execR).not.toMatch(/drop table/i);
    expect(execR).not.toMatch(/\b(update|delete\s+from|truncate)\b/i);
    expect(execR).not.toMatch(/alter table/i);
  });
});
