// Produtos e preços (13/10/2026): as contas da aba Produtos e o contrato da
// migração.
//
// O número que importa é o PREÇO DE REFERÊNCIA: é ele que a conta do cardápio
// vai usar. Vale o que o buffet pagou; sem isso, a mediana da cidade, depois a
// do estado, depois a geral.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  CATEGORIAS_PRODUTO, CATEGORIAS_RECEITA, chaveCidade, chaveDoProduto, custoDaFicha, custoDaPlanilha,
  custoPorUnidadeDaFicha, precoBaseDe, precoDeReferencia, precoNaUnidade,
  regiaoCompleta, rotuloDaFonte, rotuloEmbalagem, rotuloPorcao, rotuloRegiao, ultimoPrecoPorProduto, unidadeDoPreco,
  type Preco, type Referencia,
} from '@/lib/produtos';
import { COLUNAS_PRODUTO } from '@/lib/importacao';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');

const preco = (p: Partial<Preco>): Preco => ({
  id: 'x', produto_id: 'leite', empresa_id: 'buffet', preco: 8.49, embalagem: 395,
  preco_base: 8.49 / 395, data: '2026-10-01', cidade: 'Campinas', uf: 'SP', mercado: null,
  origem: 'manual', criado_em: '2026-10-01T12:00:00Z', ...p,
});

const ref = (r: Partial<Referencia>): Referencia => ({
  produto_id: 'leite', cidade_preco: null, cidade_n: 0, uf_preco: null, uf_n: 0,
  geral_preco: null, geral_n: 0, ...r,
});

describe('o serviço de cada categoria (15/10/2026)', () => {
  it('cada categoria cai no seu serviço; bebida e drink na aba própria; topping em dois; sem serviço vai para Outros', async () => {
    const { SERVICOS_DO_CARDAPIO, servicosDaCategoria, CATEGORIAS_RECEITA } = await import('@/lib/produtos');
    expect(servicosDaCategoria('Risotos')).toEqual(['almoco-jantar']);
    expect(servicosDaCategoria('Sorvetes')).toEqual(['sobremesas']);
    expect(servicosDaCategoria('Salgados quentes')).toEqual(['coffee-break']);
    expect(servicosDaCategoria('Bebidas sem álcool')).toEqual(['bebidas']);
    expect(servicosDaCategoria('Drinks')).toEqual(['bebidas']);
    expect(servicosDaCategoria('Toppings')).toEqual(['sobremesas', 'coffee-break']);
    expect(servicosDaCategoria('Categoria nova do buffet')).toEqual(['outros']);
    // Toda categoria da lista (menos Outros) tem serviço, e o serviço só usa categoria que existe.
    for (const c of CATEGORIAS_RECEITA.filter((x) => x !== 'Outros')) expect(servicosDaCategoria(c), c).not.toEqual(['outros']);
    for (const s of SERVICOS_DO_CARDAPIO) for (const c of s.categorias) expect(CATEGORIAS_RECEITA as readonly string[], c).toContain(c);
  });
});

describe('a embalagem e a unidade do preço', () => {
  it.each([
    ['g', 395, '395 g'],
    ['g', 1000, '1 kg'],
    ['g', 2500, '2,5 kg'],
    ['ml', 350, '350 ml'],
    ['ml', 2000, '2 L'],
    ['un', 12, '12 un'],
    ['un', 1, '1 un'],
  ] as const)('%s %d aparece como %s', (medida, tamanho, rotulo) => {
    expect(rotuloEmbalagem(medida, tamanho)).toBe(rotulo);
  });

  it('embalagem sem tamanho não vira rótulo', () => {
    expect(rotuloEmbalagem('g', 0)).toBe('');
  });

  it('a porção por pessoa usa a mesma medida, e produto sem porção fica em branco', () => {
    expect(rotuloPorcao('g', 60)).toBe('60 g');
    expect(rotuloPorcao('ml', 150)).toBe('150 ml');
    expect(rotuloPorcao('g', null)).toBe('');
  });

  it('o preço aparece por kg, por litro ou por unidade', () => {
    expect(unidadeDoPreco('g')).toBe('kg');
    expect(unidadeDoPreco('ml')).toBe('L');
    expect(unidadeDoPreco('un')).toBe('un');
  });

  it('lata de 395 g a R$ 8,49 dá R$ 21,49 por kg', () => {
    const base = precoBaseDe(8.49, 395);
    expect(precoNaUnidade(base, 'g')).toBeCloseTo(21.4937, 3);
  });

  it('dúzia a R$ 14,90 dá R$ 1,24 por unidade, sem multiplicar por mil', () => {
    expect(precoNaUnidade(precoBaseDe(14.9, 12), 'un')).toBeCloseTo(1.2417, 3);
  });

  it('preço ou embalagem zerados não fecham a conta', () => {
    expect(precoBaseDe(0, 395)).toBeNaN();
    expect(precoBaseDe(8.49, 0)).toBeNaN();
  });
});

describe('o preço mais recente de cada produto', () => {
  it('vale a data da compra, não a ordem da lista', () => {
    const mapa = ultimoPrecoPorProduto([
      preco({ id: 'antigo', data: '2026-09-01' }),
      preco({ id: 'novo', data: '2026-10-05' }),
      preco({ id: 'meio', data: '2026-09-20' }),
      preco({ id: 'outro', produto_id: 'file', data: '2026-08-01' }),
    ]);
    expect(mapa.get('leite')?.id).toBe('novo');
    expect(mapa.get('file')?.id).toBe('outro');
  });

  it('no mesmo dia vale o registrado por último', () => {
    const mapa = ultimoPrecoPorProduto([
      preco({ id: 'manha', criado_em: '2026-10-01T09:00:00Z' }),
      preco({ id: 'tarde', criado_em: '2026-10-01T16:00:00Z' }),
    ]);
    expect(mapa.get('leite')?.id).toBe('tarde');
  });
});

describe('o preço de referência', () => {
  const regional = ref({ cidade_preco: 0.02, cidade_n: 3, uf_preco: 0.022, uf_n: 9, geral_preco: 0.025, geral_n: 40 });

  it('o que o buffet pagou vem antes de qualquer mediana', () => {
    const r = precoDeReferencia(preco({ preco_base: 0.03, data: '2026-10-05' }), regional);
    // Leva também onde foi pago, para a coluna Região.
    expect(r).toEqual({
      precoBase: 0.03, fonte: 'meu', data: '2026-10-05', estimado: false, cidade: 'Campinas', uf: 'SP',
    });
  });

  it('sem preço próprio vale a cidade', () => {
    expect(precoDeReferencia(undefined, regional)).toEqual({ precoBase: 0.02, fonte: 'cidade', n: 3, estimado: false });
  });

  it('sem preço na cidade cai para o estado', () => {
    expect(precoDeReferencia(undefined, { ...regional, cidade_preco: null, cidade_n: 0 }))
      .toEqual({ precoBase: 0.022, fonte: 'estado', n: 9, estimado: false });
  });

  it('sem preço no estado cai para o geral', () => {
    expect(precoDeReferencia(undefined, ref({ geral_preco: 0.025, geral_n: 40 })))
      .toEqual({ precoBase: 0.025, fonte: 'geral', n: 40, estimado: false });
  });

  it('sem preço nenhum não inventa número', () => {
    expect(precoDeReferencia(undefined, undefined)).toBeNull();
    expect(precoDeReferencia(undefined, ref({}))).toBeNull();
  });

  it('diz de onde o número veio', () => {
    const regiao = { cidade: 'Campinas', uf: 'SP' };
    const e = { estimado: false };
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'meu', data: '2026-10-05', ...e }, regiao)).toBe('Seu preço de 05/10/2026');
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'meu', data: '2026-10-05', ...e }, regiao, true)).toBe('Preço da Regra 3 de 05/10/2026');
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'cidade', n: 1, ...e }, regiao)).toBe('Campinas, 1 preço');
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'estado', n: 9, ...e }, regiao)).toBe('SP, 9 preços');
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'geral', n: 40, ...e }, null)).toBe('Geral, 40 preços');
  });

  it('preço estimado é avisado como estimativa, venha de onde vier', () => {
    // O da própria Regra 3 (o admin olhando) e a mediana feita só de estimativa.
    expect(precoDeReferencia(preco({ origem: 'estimativa' }), undefined)?.estimado).toBe(true);
    expect(precoDeReferencia(undefined, ref({ geral_preco: 0.02, geral_n: 1, geral_estimado: true })))
      .toEqual({ precoBase: 0.02, fonte: 'geral', n: 1, estimado: true });
    // Chegou um preço de verdade na cidade: a cidade vale e não é estimativa.
    expect(precoDeReferencia(undefined, ref({ cidade_preco: 0.03, cidade_n: 1, geral_preco: 0.02, geral_n: 2, geral_estimado: false }))?.estimado).toBe(false);
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'geral', n: 1, estimado: true }, null)).toBe('Estimativa da Regra 3');
    expect(rotuloDaFonte({ precoBase: 1, fonte: 'meu', data: '2026-10-13', estimado: true }, null, true)).toBe('Estimativa da Regra 3');
  });
});

describe('a região', () => {
  it('a cidade se compara sem acento, caixa nem espaço sobrando', () => {
    expect(chaveCidade('  São   Paulo ')).toBe('sao paulo');
    expect(chaveCidade('SAO PAULO')).toBe(chaveCidade('São Paulo'));
    expect(chaveCidade(null)).toBe('');
  });

  it('só vale com cidade e estado', () => {
    expect(regiaoCompleta({ cidade: 'Campinas', uf: 'SP' })).toBe(true);
    expect(regiaoCompleta({ cidade: ' ', uf: 'SP' })).toBe(false);
    expect(regiaoCompleta({ cidade: 'Campinas', uf: '' })).toBe(false);
    expect(regiaoCompleta(null)).toBe(false);
    expect(rotuloRegiao({ cidade: 'Campinas', uf: 'SP' })).toBe('Campinas, SP');
    expect(rotuloRegiao(null)).toBe('');
  });
});

describe('produto repetido', () => {
  it('nome e marca iguais são o mesmo produto, com ou sem acento', () => {
    expect(chaveDoProduto('Creme de Leite', 'Itambé')).toBe(chaveDoProduto('creme de leite', 'itambe'));
    expect(chaveDoProduto('Creme de leite', 'Itambé')).not.toBe(chaveDoProduto('Creme de leite', 'Piracanjuba'));
    expect(chaveDoProduto('Creme de leite')).toBe(chaveDoProduto('Creme de leite', null));
  });
});

describe('a planilha de importação', () => {
  const coluna = (campo: string) => COLUNAS_PRODUTO.find((c) => c.campo === campo)!;

  it('pede nome e categoria', () => {
    expect(COLUNAS_PRODUTO.filter((c) => c.obrigatoria).map((c) => c.campo)).toEqual(['nome', 'categoria']);
    expect(coluna('categoria').converter!('')).toEqual({ erro: 'categoria é obrigatória' });
  });

  it('a categoria é uma da lista, escrita de qualquer jeito', () => {
    expect(coluna('categoria').converter!('hortifruti')).toEqual({ valor: 'Hortifrúti' });
    expect(coluna('categoria').converter!('Brinquedos')).toHaveProperty('erro');
  });

  it('a medida é g, ml ou un', () => {
    expect(coluna('medida').converter!('ML')).toEqual({ valor: 'ml' });
    expect(coluna('medida').converter!('kg')).toHaveProperty('erro');
  });

  it('fator de correção com vírgula ou com ponto dá o mesmo número', () => {
    expect(coluna('fator_correcao').converter!('1,25')).toEqual({ valor: 1.25 });
    expect(coluna('fator_correcao').converter!('1.25')).toEqual({ valor: 1.25 });
    expect(coluna('embalagem').converter!('2.500,5')).toEqual({ valor: 2500.5 });
    expect(coluna('embalagem').converter!('0')).toHaveProperty('erro');
  });

  it('produto não tem porção por pessoa: ela é da receita', () => {
    expect(COLUNAS_PRODUTO.some((c) => c.campo === 'porcao')).toBe(false);
  });

  it('não tem coluna de preço: o preço entra com data e região, na tela', () => {
    expect(COLUNAS_PRODUTO.some((c) => c.campo.includes('preco'))).toBe(false);
  });
});

describe('a porção e o preço geral (20261013170000)', () => {
  const sql = ler('supabase/migrations/20261013170000_produtos_porcao_e_preco_geral.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20261013170000_produtos_porcao_e_preco_geral.sql');

  it('a porção é opcional e, preenchida, maior que zero', () => {
    expect(sql).toContain('alter table public.prod_produto add column if not exists porcao numeric;');
    expect(sql).toContain('check (porcao is null or porcao > 0)');
  });

  it('só o preço da Regra 3 pode ficar sem região; o do buffet exige cidade e estado', () => {
    const trava = sql.slice(sql.indexOf('add constraint prod_preco_regiao_check'));
    expect(trava).toContain('(cidade is null and uf is null and empresa_id is null)');
    expect(trava).toContain("or (cidade is not null and btrim(cidade) <> '' and uf is not null and uf ~ '^[A-Z]{2}$')");
  });

  it('o desfazer apaga o preço sem região antes de voltar a exigir cidade e estado', () => {
    expect(rollback.indexOf('delete from public.prod_preco where cidade is null or uf is null;'))
      .toBeLessThan(rollback.indexOf('alter column cidade set not null'));
    expect(rollback).toContain('drop column if exists porcao;');
  });

  it('a carga da base não duplica: só entra o nome que ainda não existe na base', () => {
    const carga = ler('supabase/migrations/20261013171000_produtos_base_regra3.sql');
    expect(carga).toContain('where p.empresa_id is null');
    expect(carga).toContain('private.prod_chave_cidade(p.nome) = private.prod_chave_cidade(d.nome)');
    expect(carga).toContain("select n.id, null, d.preco, d.embalagem, d.data, 'importacao'");
    // Toda categoria da carga é uma da lista da tela.
    const usadas = new Set([...carga.matchAll(/^\('(?:[^']|'')*'(?:::text)?, '([^']+)'/gm)].map((m) => m[1]));
    expect(usadas.size).toBeGreaterThan(10);
    // São receitas: toda categoria da carga é uma parte do cardápio.
    usadas.forEach((c) => expect(CATEGORIAS_RECEITA as readonly string[]).toContain(c));
  });
});

describe('receitas (20261013190000)', () => {
  const sql = ler('supabase/migrations/20261013190000_produtos_receitas.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20261013190000_produtos_receitas.sql');

  it('o custo da planilha aparece por kg, por litro ou por unidade', () => {
    expect(custoDaPlanilha({ custo_medio: 22.71, rendimento: 1000, medida: 'g' })).toBeCloseTo(22.71, 5);
    expect(custoDaPlanilha({ custo_medio: 30, rendimento: 500, medida: 'g' })).toBeCloseTo(60, 5);
    expect(custoDaPlanilha({ custo_medio: 14.9, rendimento: 12, medida: 'un' })).toBeCloseTo(1.2417, 3);
    expect(custoDaPlanilha({ custo_medio: null, rendimento: 1000, medida: 'g' })).toBeNull();
  });

  it('a tabela nasce com RLS e as mesmas três políticas do produto', () => {
    expect(sql).toContain('create table if not exists public.prod_receita (');
    expect(sql).toContain('alter table public.prod_receita enable row level security;');
    expect(sql).toContain('revoke all on public.prod_receita from anon;');
    for (const p of ['prod_leitura', 'prod_escrita', 'prod_admin']) {
      expect(sql).toContain(`create policy ${p} on public.prod_receita`);
    }
    const escrita = sql.slice(sql.indexOf('create policy prod_escrita on public.prod_receita'), sql.indexOf('drop policy if exists prod_admin on public.prod_receita'));
    expect(escrita).not.toContain('empresa_id is null');
  });

  it('as receitas mudam de tabela com o mesmo id e o preço vira custo médio, antes de qualquer apagar', () => {
    const mover = sql.indexOf('insert into public.prod_receita (');
    const apagarPrecos = sql.indexOf('delete from public.prod_preco');
    const apagarProdutos = sql.indexOf('delete from public.prod_produto where porcao is not null;');
    const tirarColuna = sql.indexOf('alter table public.prod_produto drop column if exists porcao;');
    expect(mover).toBeGreaterThan(-1);
    expect(mover).toBeLessThan(apagarPrecos);
    expect(apagarPrecos).toBeLessThan(apagarProdutos);
    expect(apagarProdutos).toBeLessThan(tirarColuna);
    expect(sql.slice(mover, apagarPrecos)).toContain('select p.id, p.empresa_id, p.nome');
    expect(sql.slice(mover, apagarPrecos)).toContain('pr.preco, pr.data');
    expect(sql.slice(mover, apagarPrecos)).toContain('where p.porcao is not null');
  });

  it('o desfazer devolve as receitas a Produtos antes de apagar a tabela', () => {
    expect(rollback.indexOf('insert into public.prod_produto (')).toBeLessThan(rollback.indexOf('drop table if exists public.prod_receita;'));
    expect(rollback.indexOf('insert into public.prod_preco (')).toBeLessThan(rollback.indexOf('drop table if exists public.prod_receita;'));
  });
});

describe('ficha técnica (20261013210000)', () => {
  const sql = ler('supabase/migrations/20261013210000_receita_ficha_tecnica.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20261013210000_receita_ficha_tecnica.sql');

  const produtos = new Map([
    ['arroz', { fator_correcao: 1 }],
    ['file', { fator_correcao: 1.25 }],
    ['limao', { fator_correcao: 2 }],
  ]);
  const p = (precoBase: number, estimado = false) => ({ precoBase, fonte: 'geral' as const, n: 1, estimado });

  it('o custo é quantidade x fator de correção do produto x preço, somado', () => {
    // 350 g de arroz a R$ 18/kg + 200 g de filé (FC 1,25) a R$ 80/kg.
    const custo = custoDaFicha(
      [{ produto_id: 'arroz', quantidade: 350 }, { produto_id: 'file', quantidade: 200 }],
      produtos,
      new Map([['arroz', p(0.018)], ['file', p(0.08)]]),
    );
    expect(custo.total).toBeCloseTo(350 * 0.018 + 200 * 1.25 * 0.08, 6);
    expect(custo).toMatchObject({ itens: 2, semPreco: 0, estimados: 0 });
    // A ficha rende 1 kg: R$ 26,30 por kg. Rendendo 2 kg, a metade.
    expect(custoPorUnidadeDaFicha(custo, { rendimento: 1000, medida: 'g' })).toBeCloseTo(26.3, 6);
    expect(custoPorUnidadeDaFicha(custo, { rendimento: 2000, medida: 'g' })).toBeCloseTo(13.15, 6);
  });

  it('faltando o preço de um produto, não mostra custo pela metade', () => {
    const custo = custoDaFicha(
      [{ produto_id: 'arroz', quantidade: 350 }, { produto_id: 'limao', quantidade: 100 }],
      produtos,
      new Map([['arroz', p(0.018)], ['limao', null]]),
    );
    expect(custo).toMatchObject({ itens: 2, semPreco: 1 });
    expect(custoPorUnidadeDaFicha(custo, { rendimento: 1000, medida: 'g' })).toBeNull();
  });

  it('conta quantos preços são estimativa e não calcula ficha vazia', () => {
    const custo = custoDaFicha(
      [{ produto_id: 'arroz', quantidade: 350 }, { produto_id: 'file', quantidade: 200 }],
      produtos,
      new Map([['arroz', p(0.018, true)], ['file', p(0.08)]]),
    );
    expect(custo.estimados).toBe(1);
    const vazia = custoDaFicha([], produtos, new Map());
    expect(custoPorUnidadeDaFicha(vazia, { rendimento: 1000, medida: 'g' })).toBeNull();
  });

  it('o banco recusa receita sem produto e grava receita e ficha de uma vez', () => {
    const fn = sql.slice(sql.indexOf('create or replace function public.prod_salvar_receita'), sql.indexOf('grant execute on function public.prod_salvar_receita'));
    expect(fn).toContain('jsonb_array_length(p_itens) = 0');
    expect(fn).toContain("'A receita precisa de pelo menos um produto na ficha técnica'");
    // Com a permissão de quem chama: as políticas das tabelas continuam mandando.
    expect(fn).toContain('security invoker');
    expect(fn.indexOf('delete from public.prod_receita_item where receita_id = v_id;'))
      .toBeLessThan(fn.indexOf('insert into public.prod_receita_item'));
  });

  it('a ficha segue a receita: quem não lê a receita não lê os produtos dela', () => {
    expect(sql).toContain('alter table public.prod_receita_item enable row level security;');
    const leitura = sql.slice(sql.indexOf('create policy prod_leitura on public.prod_receita_item'), sql.indexOf('drop policy if exists prod_escrita on public.prod_receita_item'));
    expect(leitura).toContain('using (exists (select 1 from public.prod_receita r where r.id = receita_id));');
    const escrita = sql.slice(sql.indexOf('create policy prod_escrita on public.prod_receita_item'), sql.indexOf('drop policy if exists prod_admin on public.prod_receita_item'));
    expect(escrita).toContain('r.empresa_id = private.empresa_produtos()');
    expect(escrita).toContain('private.pode_editar_crm()');
  });

  it('receita da base só usa produto da base', () => {
    const gatilho = sql.slice(sql.indexOf('create or replace function public.prod_receita_item_confere'), sql.indexOf('drop trigger if exists trg_prod_receita_item_confere'));
    expect(gatilho).toContain('if v_produto is not null and v_produto is distinct from v_receita then');
  });

  it('produto que está em ficha não se apaga, e a ficha some com a receita', () => {
    expect(sql).toContain('references public.prod_receita(id) on delete cascade');
    expect(sql).toContain('references public.prod_produto(id) on delete restrict');
    expect(sql).toContain('constraint prod_receita_item_unico unique (receita_id, produto_id)');
  });

  it('o preço estimado é uma origem própria e a referência avisa quando é só estimativa', () => {
    expect(sql).toContain("check (origem in ('manual', 'nota', 'importacao', 'estimativa'));");
    expect(sql).toContain('cidade_estimado boolean, uf_estimado boolean, geral_estimado boolean');
    expect(sql).toContain('coalesce(bool_and(u.estimado), false)');
  });

  it('o desfazer apaga a ficha e o preço estimado, e a referência volta ao retorno antigo', () => {
    expect(rollback).toContain('drop table if exists public.prod_receita_item;');
    expect(rollback).toContain("delete from public.prod_preco where origem = 'estimativa';");
    expect(rollback).toContain('rename column rendimento to embalagem;');
    expect(rollback).not.toContain('geral_estimado');
  });
});

describe('a migração', () => {
  const sql = ler('supabase/migrations/20261013150000_produtos_e_precos.sql');
  const rollback = ler('supabase/migrations/ROLLBACK-20261013150000_produtos_e_precos.sql');

  it('as três tabelas nascem com RLS e sem acesso para anônimo', () => {
    for (const t of ['prod_produto', 'prod_preco', 'prod_config']) {
      expect(sql).toContain(`create table if not exists public.${t} (`);
    }
    expect(sql).toContain('alter table public.prod_produto enable row level security;');
    expect(sql).toContain('alter table public.prod_preco   enable row level security;');
    expect(sql).toContain('alter table public.prod_config  enable row level security;');
    expect(sql).toContain('revoke all on public.prod_produto, public.prod_preco, public.prod_config from anon;');
  });

  it('o buffet lê a base e os próprios produtos, e só escreve nos próprios', () => {
    const leitura = sql.slice(sql.indexOf('create policy prod_leitura on public.prod_produto'), sql.indexOf('drop policy if exists prod_escrita on public.prod_produto'));
    expect(leitura).toContain("(empresa_id is null and calendario.tem_funcionalidade('produtos'))");
    expect(leitura).toContain('or empresa_id = private.empresa_produtos()');
    const escrita = sql.slice(sql.indexOf('create policy prod_escrita on public.prod_produto'), sql.indexOf('drop policy if exists prod_admin on public.prod_produto'));
    expect(escrita).not.toContain('empresa_id is null');
    expect(escrita).toContain('with check (empresa_id = private.empresa_produtos() and private.pode_editar_crm())');
  });

  it('um buffet não lê o preço que outro registrou', () => {
    const leitura = sql.slice(sql.indexOf('create policy prod_leitura on public.prod_preco'), sql.indexOf('drop policy if exists prod_escrita on public.prod_preco'));
    expect(leitura).toContain('using (empresa_id = private.empresa_produtos());');
    expect(leitura).not.toContain('is null');
  });

  it('a referência da região só devolve número agregado, para quem tem a funcionalidade', () => {
    const fn = sql.slice(sql.indexOf('create or replace function public.prod_referencias'), sql.indexOf('grant execute on function public.prod_referencias'));
    expect(fn).toContain("where calendario.tem_funcionalidade('produtos')");
    expect(fn).toContain('percentile_cont(0.5)');
    expect(fn).toContain('p.empresa_id is null');
    // Quem registrou não sai na resposta: só a mediana e a contagem.
    expect(fn.slice(0, fn.indexOf('language sql'))).not.toContain('empresa_id');
    expect(sql).toContain('revoke execute on function public.prod_referencias(text, text) from public, anon;');
  });

  it('a chave da cidade do banco troca os mesmos acentos que a da tela', () => {
    const m = sql.match(/translate\(lower\(btrim\(coalesce\(p_cidade, ''\)\)\),\s*'([^']+)',\s*'([^']+)'\)/);
    expect(m).not.toBeNull();
    const [, de, para] = m!;
    expect([...de]).toHaveLength([...para].length);
    [...de].forEach((letra, i) => expect(chaveCidade(letra)).toBe([...para][i]));
  });

  it("a funcionalidade 'produtos' entra entre as que abrem tela, com o mesmo revoke", () => {
    const m = sql.match(/function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/);
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toContain('produtos');
    expect(sql).toContain('revoke all on function calendario.funcionalidades_com_tela() from public, anon, authenticated, service_role;');
  });

  it('o desfazer tira as tabelas, as funções e a funcionalidade', () => {
    for (const t of ['prod_config', 'prod_preco', 'prod_produto']) {
      expect(rollback).toContain(`drop table if exists public.${t};`);
    }
    expect(rollback.indexOf('drop table if exists public.prod_preco;'))
      .toBeLessThan(rollback.indexOf('drop table if exists public.prod_produto;'));
    const m = rollback.match(/function calendario\.funcionalidades_com_tela\(\)[\s\S]*?select array\[([^\]]*)\]/);
    expect([...m![1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).not.toContain('produtos');
    expect(rollback).toContain("set features = array_remove(features, 'produtos')");
  });

  it('produto usa as categorias da lista de compras; receita, as partes do cardápio', () => {
    const produtos = CATEGORIAS_PRODUTO as readonly string[];
    const receitas = CATEGORIAS_RECEITA as readonly string[];
    expect(produtos[0]).toBe('Hortifrúti');
    expect(produtos).toContain('Secos');
    expect(produtos).not.toContain('Risotos');
    // A recepção vem antes do almoço; o coffee break, depois dos doces.
    expect(receitas[0]).toBe('Ilha gastronômica');
    expect(receitas.indexOf('Finger food')).toBeLessThan(receitas.indexOf('Saladas'));
    expect(receitas.indexOf('Bolos')).toBeLessThan(receitas.indexOf('Bolos e doces'));
    expect(receitas.indexOf('Carnes')).toBeLessThan(receitas.indexOf('Sobremesas individuais'));
    expect(receitas).not.toContain('Hortifrúti');
    expect(produtos[produtos.length - 1]).toBe('Outros');
    expect(receitas[receitas.length - 1]).toBe('Outros');
    expect(new Set(receitas).size).toBe(receitas.length);
  });

  it('as categorias da tela cabem na trava do banco (texto não vazio)', () => {
    expect(CATEGORIAS_PRODUTO.every((c) => c.trim() !== '')).toBe(true);
    expect(new Set(CATEGORIAS_PRODUTO).size).toBe(CATEGORIAS_PRODUTO.length);
  });
});

describe('base do gerador de cardápios (20261014200000)', () => {
  const sql = ler('supabase/migrations/20261014200000_base_do_gerador.sql');

  it('não duplica: produto e receita só entram com nome novo, e a troca de preço só acontece uma vez', () => {
    expect(sql).toContain('private.prod_chave_cidade(x.nome) = private.prod_chave_cidade(p.nome)');
    expect(sql).toContain('private.prod_chave_cidade(x.nome) = private.prod_chave_cidade(r.nome)');
    expect(sql).toContain("pr.empresa_id is null and pr.origem = 'importacao')");
    // A troca apaga só a estimativa da Regra 3, nunca preço de buffet.
    expect(sql).toContain("where pr.produto_id = a.id and pr.empresa_id is null and pr.origem = 'estimativa'");
  });

  it('toda receita tem ficha e toda categoria é uma parte do cardápio da tela', () => {
    const linhas = [...sql.matchAll(/^\('(?:[^']|'')*'(?:::text)?,'([^']+)'(?:::text)?,'(g|ml|un)'(?:::text)?,[^\n]*array\[([^\]]*)\]\),?$/gm)];
    expect(linhas).toHaveLength(173);
    linhas.forEach((m) => {
      expect(CATEGORIAS_RECEITA as readonly string[]).toContain(m[1]);
      expect(m[3].length).toBeGreaterThan(0);
    });
  });
});

describe('regiaoDoPreco (coluna Região, 14/10/2026)', () => {
  const ref = (r: Partial<import('@/lib/produtos').PrecoDeReferencia>) =>
    ({ precoBase: 0.01, fonte: 'meu', estimado: false, ...r }) as import('@/lib/produtos').PrecoDeReferencia;
  const campinas = { cidade: 'Campinas', uf: 'SP' };

  it('preço próprio mostra onde foi pago; sem região é geral', async () => {
    const { regiaoDoPreco } = await import('@/lib/produtos');
    expect(regiaoDoPreco(ref({ uf: 'SP', cidade: null }), null)).toBe('SP');
    expect(regiaoDoPreco(ref({ uf: 'SP', cidade: 'Campinas' }), null)).toBe('Campinas, SP');
    expect(regiaoDoPreco(ref({ uf: null, cidade: null }), null)).toBe('Geral');
  });

  it('a mediana mostra a região do buffet que está olhando', async () => {
    const { regiaoDoPreco } = await import('@/lib/produtos');
    expect(regiaoDoPreco(ref({ fonte: 'cidade' }), campinas)).toBe('Campinas, SP');
    expect(regiaoDoPreco(ref({ fonte: 'estado' }), campinas)).toBe('SP');
    expect(regiaoDoPreco(ref({ fonte: 'geral' }), campinas)).toBe('Geral');
  });
});
