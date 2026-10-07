// A migração 20261006230000 (pedido 9 do dono, 06/10/2026): a validade da
// oferta passa a ser em DIAS, contada da compra de cada pessoa, e a data fixa
// sai da regra. Conferido no texto dos dois SQL, sem banco (a conta de datas foi
// simulada com SELECT sobre valores fixos no banco, só leitura; a mesma conta
// do guru-processador roda de verdade em src/test/guru.test.ts, em
// "a validade em dias, contada da compra").
//
// O que mais importa: uma conta só (guru_fim_da_compra) para todas as funções,
// com o dia da compra em Brasília como primeiro dia; a mesma data da compra em
// todo lugar; nenhuma função lendo a data fixa nem os dias do produto; a RPC da
// tela gravando os dias e o site antigo continuando a funcionar; e o ROLLBACK
// voltando as definições vivas linha por linha.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261006230000_ofertas_validade_em_dias.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261006230000_ofertas_validade_em_dias.sql');
const soPelaOferta = ler('supabase/migrations/20260916120000_acesso_so_pela_oferta.sql');
const antesDaVenda = ler('supabase/migrations/20261005200000_ofertas_antes_da_venda.sql');
const processador = ler('supabase/functions/guru-processador/index.ts');

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** O texto sem os comentários de linha, para as buscas não acharem texto de comentário. */
const tirarComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');

/** O texto com os espaços juntados, para conferir sem depender da indentação. */
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Todos os create function de um nome, do "create" até o fechamento do corpo ($$; ou $function$;). */
function funcoes(texto: string, nome: string): string[] {
  const achadas: string[] = [];
  const re = new RegExp(`create (or replace )?function calendario\\.${escapar(nome)}\\(`, 'g');
  for (const m of texto.matchAll(re)) {
    const inicio = m.index!;
    const as = texto.slice(inicio).search(/\nas (\$[a-z]*\$)/);
    const tag = texto.slice(inicio + as).match(/\nas (\$[a-z]*\$)/)![1];
    const abre = inicio + as + texto.slice(inicio + as).indexOf(tag);
    const fecha = texto.indexOf(`${tag};`, abre + tag.length);
    if (fecha < 0) throw new Error(`função ${nome} sem o fechamento ${tag};`);
    achadas.push(texto.slice(inicio, fecha + tag.length + 1));
  }
  return achadas;
}

/** A única definição de um nome (falha se houver zero ou mais de uma). */
function funcao(texto: string, nome: string): string {
  const todas = funcoes(texto, nome);
  if (todas.length !== 1) throw new Error(`função ${nome}: ${todas.length} definições`);
  return todas[0];
}

/** A definição cuja lista de parâmetros contém `marca`. */
function funcaoCom(texto: string, nome: string, marca: string): string {
  const todas = funcoes(texto, nome).filter((f) => f.slice(0, f.indexOf(')')).includes(marca));
  if (todas.length !== 1) throw new Error(`função ${nome} com ${marca}: ${todas.length} definições`);
  return todas[0];
}

/** O corpo sem comentários, com os espaços juntados. */
const corpo = (f: string) => junto(tirarComentarios(f));

/** As mensagens de erro (raise exception '...') de um texto. */
const mensagens = (t: string) => [...t.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1]);

/** O bloco do primeiro "do $$ ... $$;" depois de `depois`. */
function blocoDo(texto: string, depois = 0): string {
  const i = texto.indexOf('\ndo $$', depois);
  if (i < 0) throw new Error('bloco do não achado');
  const j = texto.indexOf('\n$$;', i + 6);
  return texto.slice(i, j + 4);
}

const TRAVESSAO = String.fromCharCode(0x2014);
const MESAS = 'kirvano:dac882c5';
const MESAS_TESTE = 'kirvano:8adf42e9';

/** A conta canônica: dia da compra em Brasília + dias - 1, fim do dia em Brasília. */
const CONTA = "calendario.guru_fim_do_vencimento( (p_compra at time zone '+03:00')::date + (greatest(p_dias, 1) - 1))";
/** O fim de um direito, igual no recalcular, na prévia da tela e nos dados da migração. */
const FIM_DO_DIREITO = 'calendario.guru_fim_da_compra( calendario.guru_compra_do_direito(d.origem_id, d.inicio), o.duracao_dias)';
const DATA_DA_COMPRA = 'coalesce(v.confirmada_em, v.criada_em, v.importado_em)';

const FUNCOES_QUE_DECIDEM = [
  'guru_acessos_por_compras', 'guru_recalcular_oferta', 'guru_ofertas_do_grupo_definir',
];

describe('a migração da validade em dias: o padrão dos arquivos', () => {
  it('lock_timeout antes de tudo, sem travessão e recarregando o PostgREST no fim', () => {
    for (const texto of [sql, rollback]) {
      expect(texto).not.toContain(TRAVESSAO);
      const trava = texto.indexOf("set local lock_timeout = '5s';");
      expect(trava).toBeGreaterThan(-1);
      expect(trava).toBeLessThan(texto.search(/^(alter|create|drop|revoke|grant|insert|update|delete|do|comment) /m));
      const i = texto.lastIndexOf("notify pgrst, 'reload schema';");
      expect(i).toBeGreaterThan(-1);
      expect(texto.slice(i).split('\n').slice(1).every((l) => l.trim() === '' || l.trim().startsWith('--'))).toBe(true);
    }
  });

  it('o cabeçalho traz o pedido do dono, os exemplos dele e a ordem de publicação', () => {
    expect(sql).toContain('se a oferta X');
    expect(sql).toContain('30 dias, compra em 01/10 (00:00 ou 23:50) vale até 30/10');
    expect(sql).toContain('ORDEM DE PUBLICAÇÃO: esta migração, depois o guru-processador novo, depois o');
    expect(sql).toContain('Desfazer: ROLLBACK-20261006230000_ofertas_validade_em_dias.sql');
  });

  it('não redefine a sincronização, o "outra coisa segura o grupo" nem a liberação do aviãozinho', () => {
    // Várias compras da mesma pessoa: o grupo vale até o fim mais distante, e
    // manual x compra continua igual. Isso mora nestas funções, que não mudam.
    for (const nome of ['guru_sincronizar_grupos', 'guru_grupo_seguro', 'guru_liberar_por_compras',
      'guru_resumo_por_compras', 'meu_acesso_por_compras', 'guru_reenfileirar_por_oferta']) {
      expect(funcoes(sql, nome), nome).toHaveLength(0);
    }
  });
});

describe('a conta de datas', () => {
  it('guru_fim_da_compra: o dia da compra em Brasília é o primeiro, vale até o fim do último', () => {
    const f = funcao(sql, 'guru_fim_da_compra');
    expect(f).toContain('create or replace function calendario.guru_fim_da_compra(p_compra timestamptz, p_dias integer)');
    expect(f).toMatch(/\nimmutable\n/);
    const c = corpo(f);
    expect(c).toContain('when p_dias is null or p_compra is null then null');
    expect(c).toContain(junto(CONTA));
    // O sinal invertido do fuso fixo do Postgres: '+03:00' é Brasília.
    expect(c).not.toContain("'-03:00'");
    // Nada de somar intervalo à hora da compra (era a conta de 15/09/2026).
    expect(c).not.toContain('make_interval');
    expect(c).not.toContain('interval');
  });

  it('guru_compra_do_direito: a venda da transação, senão o inicio do direito', () => {
    const c = corpo(funcao(sql, 'guru_compra_do_direito'));
    expect(c).toContain(`select coalesce( (select ${DATA_DA_COMPRA} from calendario.guru_vendas v where v.transacao_id = p_origem_id), p_inicio);`);
  });

  it('as duas são internas: só o service_role executa', () => {
    const s = corpo(sql);
    for (const f of ['guru_fim_da_compra(timestamptz, integer)', 'guru_compra_do_direito(text, timestamptz)']) {
      expect(s).toContain(`revoke all on function calendario.${f} from public, anon, authenticated;`);
      expect(s).toContain(`grant execute on function calendario.${f} to service_role;`);
    }
  });

  it('o processador faz a mesma conta, com o mesmo fuso fixo', () => {
    expect(processador).toContain('const TRES_HORAS_MS = 3 * 60 * 60 * 1000;');
    expect(processador).toContain('function fimDaCompra(compraEm: string, dias: number | null | undefined): string | null {');
    expect(processador).toContain('diaDaCompra.getUTCDate() + Math.max(1, n) - 1');
    expect(processador).toContain('return `${dia}T23:59:59.999-03:00`;');
    // E a mesma data da compra: confirmação, pedido, criação (as colunas
    // confirmada_em e criada_em que registrarNaBase grava), senão agora.
    expect(processador).toContain('return quando(datas.confirmed_at) ?? quando(datas.ordered_at) ?? quando(datas.created_at)');
    expect(processador).toContain('criada_em: quando(datas.ordered_at) ?? quando(datas.created_at),');
    expect(processador).toContain('confirmada_em: quando(datas.confirmed_at),');
  });
});

describe('quem decide o acesso usa a conta nova e nada mais', () => {
  it('nenhuma função lê a data fixa, chama o fim do dia direto ou lê os dias do produto', () => {
    for (const nome of FUNCOES_QUE_DECIDEM) {
      const c = corpo(funcao(sql, nome));
      expect(c, nome).not.toContain('data_vencimento');
      expect(c, nome).not.toContain('guru_fim_do_vencimento');
      expect(c, nome).not.toMatch(/\bp\.duracao_dias\b|guru_produtos\s+\w+\s+on[^;]*duracao/);
    }
    const salvar = corpo(funcaoCom(sql, 'guru_oferta_salvar', 'p_duracao_dias'));
    expect(salvar).not.toContain('guru_fim_do_vencimento');
    // A data só aparece para ser gravada nula e nas chaves de compatibilidade.
    expect(salvar.match(/data_vencimento/g)).toHaveLength(3);
    expect(salvar).toContain('data_vencimento = null,');
    expect(salvar).toContain("'data_vencimento', null,");
  });

  it('guru_acessos_por_compras: a validade da oferta contada da data da compra de cada venda', () => {
    const f = funcao(sql, 'guru_acessos_por_compras');
    const c = corpo(f);
    expect(c).toContain('o.duracao_dias as dias,');
    expect(c).toContain(`${DATA_DA_COMPRA} as inicio,`);
    expect(c).toContain('calendario.guru_fim_da_compra(x.inicio, x.dias) as fim');
    // Mesma assinatura, mesmo retorno e mesmos motivos de antes.
    const antiga = corpo(funcao(soPelaOferta, 'guru_acessos_por_compras'));
    const comoAntes = c
      .replace('o.duracao_dias as dias,', 'o.data_vencimento as vencimento,')
      .replace('calendario.guru_fim_da_compra(x.inicio, x.dias) as fim', 'calendario.guru_fim_do_vencimento(x.vencimento) as fim');
    expect(comoAntes).toBe(antiga);
    expect(sql).toContain('revoke all on function calendario.guru_acessos_por_compras(text, uuid) from public, anon, authenticated, service_role;');
  });

  it('guru_recalcular_oferta: o fim de cada direito pela compra dele e todas as contas ressincronizadas', () => {
    const c = corpo(funcao(sql, 'guru_recalcular_oferta'));
    expect(c).toContain(`${junto(FIM_DO_DIREITO)} as fim`);
    expect(c).toContain("where d.oferta_id = p_oferta_id and d.status <> 'revogado'");
    // O caminho da tela não muda: toda conta com direito da oferta.
    expect(c).toContain('select distinct d.user_id from calendario.guru_direitos d where d.oferta_id = p_oferta_id loop perform calendario.guru_sincronizar_grupos(v_user);');
    const antiga = corpo(funcao(soPelaOferta, 'guru_recalcular_oferta'));
    expect(c.replace(junto(FIM_DO_DIREITO), 'calendario.guru_fim_do_vencimento(o.data_vencimento)')).toBe(antiga);
    expect(sql).toContain('grant execute on function calendario.guru_recalcular_oferta(text) to service_role;');
  });

  it('guru_ofertas_do_grupo_definir: a venda parada das que entram volta sem olhar data; o resto é igual', () => {
    const nova = corpo(funcao(sql, 'guru_ofertas_do_grupo_definir'));
    expect(nova).toContain('where o.oferta_id = any (v_entraram) and o.group_id = p_group_id; if cardinality(v_liberam) > 0 then');
    const velha = corpo(funcao(antesDaVenda, 'guru_ofertas_do_grupo_definir'));
    const condicaoDeData = ' and (o.data_vencimento is null or calendario.guru_fim_do_vencimento(o.data_vencimento) > now())';
    expect(velha).toContain(condicaoDeData);
    expect(nova).toBe(velha.replace(condicaoDeData, ''));
    expect(sql).toContain('grant  execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;');
  });
});

describe('a RPC de salvar a oferta (tela)', () => {
  const nova = funcaoCom(sql, 'guru_oferta_salvar', 'p_duracao_dias');
  const ponte = funcaoCom(sql, 'guru_oferta_salvar', 'p_data_vencimento');
  const c = corpo(nova);

  it('recebe os dias no lugar da data e confere de 1 a 36500, com mensagem', () => {
    expect(junto(nova)).toContain('create or replace function calendario.guru_oferta_salvar( p_oferta_id text, p_group_id uuid, p_duracao_dias integer, p_simular boolean default true )');
    expect(c).toContain("if p_duracao_dias is not null and (p_duracao_dias < 1 or p_duracao_dias > 36500) then raise exception 'A validade precisa ser um número inteiro de dias, de 1 a 36500.' using errcode = '22023';");
    expect(c).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then");
    expect(c).toContain('v_muda_dias := p_duracao_dias is distinct from v_atual.duracao_dias;');
  });

  it('grava os dias e sempre apaga a data', () => {
    expect(c).toContain('(oferta_id, produto_id, nome, group_id, duracao_dias, data_vencimento, visto_em, atualizado_em) values (p_oferta_id, v_produto_id, coalesce(v_nome, \'\'), p_group_id, p_duracao_dias, null, now(), now())');
    expect(c).toContain('set group_id = excluded.group_id, duracao_dias = excluded.duracao_dias, data_vencimento = null, atualizado_em = now();');
  });

  it('a prévia por conta dá a cada direito o fim novo pela compra dele, a mesma conta do recalcular', () => {
    expect(c).toContain(`${junto(FIM_DO_DIREITO).replace('o.duracao_dias)', 'p_duracao_dias)')} as fim_depois`);
    expect(c).toContain("case when bool_or(x.fim_depois is null) then 'infinity'::timestamptz else max(x.fim_depois) end as esta_depois");
  });

  it('a prévia por conta junta as outras ofertas do mesmo grupo como a sincronização (revisão de 06/10/2026)', () => {
    // Oferta A sem prazo e B de 365 dias no mesmo grupo: 30 dias em A encurta a
    // conta até o fim de B. O "sim ou não" de guru_grupo_seguro dizia 0.
    const outras = (grupo: string) => "(select case when bool_or(d2.fim is null) then 'infinity'::timestamptz else max(d2.fim) end"
      + ' from calendario.guru_direitos d2 join calendario.guru_ofertas o2 on o2.oferta_id = d2.oferta_id'
      + " where d2.user_id = c.user_id and d2.oferta_id <> p_oferta_id and d2.status in ('ativo','carencia','em_risco')"
      + ` and o2.group_id = ${grupo})`;
    expect(c).toContain(`${outras('v_atual.group_id')} as outros_hoje`);
    expect(c).toContain(`${outras('p_group_id')} as outros_depois`);
    expect(c).toContain('case when p_group_id is not distinct from v_atual.group_id then greatest(e.esta_depois, e.outros_hoje) else e.outros_hoje end as fica_hoje');
    expect(c).toContain('greatest(e.esta_depois, e.outros_depois) as fica_no_depois');
    // A referência é a sincronização: o mesmo jeito de juntar, os mesmos
    // status e as mesmas exceções (membro de equipe e linha manual).
    const sinc = corpo(funcao(soPelaOferta, 'guru_sincronizar_grupos'));
    expect(sinc).toContain('case when bool_or(d.fim is null) then null else max(d.fim) end as df');
    expect(sinc).toContain("d.status in ('ativo','carencia','em_risco')");
    expect(sinc).toContain('if exists (select 1 from calendario.members m where m.member_user_id = p_user_id) then');
    expect(sinc).toContain("and uag.origem = 'guru'");
    expect(c).toContain('exists (select 1 from calendario.members m where m.member_user_id = c.user_id) as membro,');
    expect(c).toContain("v_atual.group_id is not null and not e.membro and e.origem_hoje is distinct from 'manual' as mexe_hoje,");
    expect(c).toContain("p_group_id is not null and not e.membro and e.origem_no_depois is distinct from 'manual' as mexe_no_depois");
    expect(c).not.toContain('guru_grupo_seguro');
  });

  it('o hoje da prévia é o vínculo de verdade, e a volta de quem está sem a linha aparece', () => {
    // A c5a0a39a (vínculo tirado à mão em 05/10/2026) não conta como "com
    // acesso" e a volta dela, que a gravação faz, aparece e pede confirmação.
    expect(c).toContain('left join calendario.user_access_groups uh on uh.user_id = c.user_id and uh.group_id = v_atual.group_id');
    expect(c).toContain('left join calendario.user_access_groups ud on ud.user_id = c.user_id and ud.group_id = p_group_id');
    expect(c).toContain("case when uh.user_id is not null then coalesce(uh.data_fim, 'infinity'::timestamptz) end as vinculo_hoje,");
    expect(c).toContain('v_muda := v_muda_dias or v_muda_grupo;');
    expect(c).toContain('select count(*) filter (where f.vinculo_hoje > now()),');
    expect(c).toContain('count(*) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now() and not coalesce(f.fica_hoje > now(), false)),');
    expect(c).toContain('count(*) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now() and f.fica_hoje > now() and f.fica_hoje < f.vinculo_hoje),');
    expect(c).toContain('min(f.fica_hoje) filter (where v_muda and f.mexe_hoje and f.vinculo_hoje > now() and f.fica_hoje > now() and f.fica_hoje < f.vinculo_hoje),');
    expect(c).toContain('count(*) filter (where v_muda and f.mexe_no_depois and not coalesce(f.vinculo_hoje > now(), false) and not coalesce(f.vinculo_no_depois > now(), false) and f.fica_no_depois > now()),');
    expect(c).toContain('count(*) filter (where v_muda and f.mexe_hoje and not f.tem_linha_hoje and p_group_id is not distinct from v_atual.group_id and f.fica_hoje > now())'
      + ' into v_com_acesso, v_perdem, v_encurtam, v_primeiro, v_voltam, v_voltam_sem_vinculo from depois f;');
  });

  it('a prévia das vendas: os compradores, os que ficam com o prazo acabado e os que já estavam', () => {
    expect(c).toContain(`calendario.guru_fim_da_compra(${DATA_DA_COMPRA}, p_duracao_dias) as fim,`
      + ` calendario.guru_fim_da_compra(${DATA_DA_COMPRA}, v_atual.duracao_dias) as fim_antes`
      + ' from calendario.guru_vendas v where v.oferta_id = p_oferta_id and v.pagou');
    expect(c).toContain('select x.comprador_id, bool_or(x.fim is null or x.fim > now()) as vale,'
      + ' bool_or(x.fim_antes is null or x.fim_antes > now()) as vale_antes from vendas x group by x.comprador_id');
    expect(c).toContain('select count(*), count(*) filter (where not c.vale), count(*) filter (where not c.vale_antes)'
      + ' into v_compradores, v_prazo_acabado, v_prazo_acabado_antes from por_comprador c;');
  });

  it('recalcula quando muda grupo ou dias e devolve a venda parada se a oferta tem grupo, sem olhar data', () => {
    expect(c).toContain('if v_muda then v_resultado := calendario.guru_recalcular_oferta(p_oferta_id);');
    expect(c).toContain('if p_group_id is not null then v_reenfileiradas := calendario.guru_reenfileirar_por_oferta(array[p_oferta_id]); end if;');
    expect(c).not.toContain('v_corte');
  });

  it('a resposta tem as chaves novas e as de antes, para o site antigo', () => {
    for (const chave of ['duracao_dias', 'duracao_dias_antes', 'muda_validade', 'compradores_prazo_acabado',
      'compradores_prazo_acabado_antes', 'contas_voltam_sem_vinculo', 'muda_grupo', 'muda_acesso', 'compradores', 'contas_com_acesso_hoje', 'contas_perdem_agora',
      'contas_encurtam', 'primeiro_corte_em', 'contas_voltam', 'simulado', 'resultado', 'reenfileiradas']) {
      expect(c, chave).toContain(`'${chave}',`);
    }
    expect(c).toContain("'data_vencimento', null,");
    expect(c).toContain("'vence_em', null,");
    expect(c).toContain("'ja_vencida', false,");
    expect(c).toContain("'muda_vencimento', v_muda_dias,");
    expect(c).toContain("'compradores_sem_acesso_pela_data', v_prazo_acabado,");
    expect(c).toContain("'vendas_depois_do_vencimento', 0");
  });

  it('a ponte de antes: data vazia mantém os dias e segue; data preenchida é recusada', () => {
    const p = corpo(ponte);
    expect(junto(ponte)).toContain('create or replace function calendario.guru_oferta_salvar( p_oferta_id text, p_group_id uuid, p_data_vencimento date, p_simular boolean default true )');
    expect(p).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then");
    expect(p).toContain("if p_data_vencimento is not null then raise exception 'A validade da oferta passou a ser em dias contados da compra e a data não é mais aceita. Recarregue a lista; o campo de dias chega com a atualização do site.'");
    expect(p).toContain('return calendario.guru_oferta_salvar( p_oferta_id => p_oferta_id, p_group_id => p_group_id, p_duracao_dias => (select o.duracao_dias from calendario.guru_ofertas o where o.oferta_id = p_oferta_id)::integer, p_simular => p_simular);');
  });

  it('as duas só abrem para o admin logado (authenticated), como antes', () => {
    const s = corpo(sql);
    for (const assinatura of ['(text, uuid, integer, boolean)', '(text, uuid, date, boolean)']) {
      expect(s).toContain(`revoke all on function calendario.guru_oferta_salvar${assinatura} from public, anon, service_role;`);
      expect(s).toContain(`grant execute on function calendario.guru_oferta_salvar${assinatura} to authenticated;`);
    }
  });
});

describe('o catálogo da tela', () => {
  const cat = funcao(sql, 'guru_ofertas_do_catalogo');

  it('as 21 colunas de antes, na mesma ordem, e duracao_dias no fim', () => {
    const retorno = junto(cat.slice(cat.indexOf('returns table('), cat.indexOf(')\nlanguage')));
    const colunas = retorno.replace('returns table(', '').split(',').map((x) => x.trim().split(' ')[0]);
    const velho = funcao(antesDaVenda, 'guru_ofertas_do_catalogo');
    const antes = junto(velho.slice(velho.indexOf('returns table('), velho.indexOf(')\nlanguage')))
      .replace('returns table(', '').split(',').map((x) => x.trim().split(' ')[0]);
    expect(antes).toHaveLength(21);
    expect(colunas).toEqual([...antes, 'duracao_dias']);
    expect(junto(cat)).toContain('alterada_na_plataforma timestamptz, duracao_dias integer)');
    expect(sql.indexOf('drop function if exists calendario.guru_ofertas_do_catalogo();'))
      .toBeLessThan(sql.indexOf('create function calendario.guru_ofertas_do_catalogo()'));
  });

  it('data_vencimento sempre nula nos dois ramos; a oferta sem venda fica por grupo ou dias', () => {
    const c = corpo(cat);
    expect(c).not.toContain('o.data_vencimento');
    expect(c).toContain('d.ultima_venda_paga, null::date as data_vencimento,');
    expect(c).toContain('null::timestamptz, null::timestamptz, null::date, o.fonte');
    expect(c).toContain('or o.group_id is not null or o.duracao_dias is not null or (o.ativa');
    expect(c.match(/o\.duracao_dias/g)).toHaveLength(3);
    expect(c.match(/calendario\.has_role\(auth\.uid\(\), 'admin'\)/g)).toHaveLength(3);
  });

  it('o resto é a definição viva, linha por linha', () => {
    const velho = corpo(funcao(antesDaVenda, 'guru_ofertas_do_catalogo'));
    const comoAntes = corpo(cat)
      .replace(', alterada_na_plataforma timestamptz, duracao_dias integer)', ', alterada_na_plataforma timestamptz)')
      .replace('null::date as data_vencimento,', 'o.data_vencimento,')
      .replace('o.alterada_na_plataforma, o.duracao_dias from das_vendas d', 'o.alterada_na_plataforma from das_vendas d')
      .replace('null::timestamptz, null::timestamptz, null::date, o.fonte', 'null::timestamptz, null::timestamptz, o.data_vencimento, o.fonte')
      .replace('o.alterada_na_plataforma, o.duracao_dias from calendario.guru_ofertas o', 'o.alterada_na_plataforma from calendario.guru_ofertas o')
      .replace('or o.duracao_dias is not null', 'or o.data_vencimento is not null');
    expect(comoAntes).toBe(velho);
    expect(sql).toContain('grant  execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;');
  });
});

describe('a regra da coluna e os dados', () => {
  it('duracao_dias de 1 a 36500, o mesmo teto da RPC', () => {
    const s = corpo(sql);
    expect(s).toContain('alter table calendario.guru_ofertas drop constraint if exists guru_ofertas_duracao_dias_check;');
    expect(s).toContain('add constraint guru_ofertas_duracao_dias_check check (duracao_dias is null or duracao_dias between 1 and 36500);');
  });

  it('o antes fica guardado numa tabela fechada, antes de qualquer dado mudar', () => {
    const s = corpo(sql);
    expect(s).toContain('create table if not exists calendario.guru_validade_em_dias_antes (');
    expect(s).toContain('alter table calendario.guru_validade_em_dias_antes enable row level security;');
    expect(s).toContain('revoke all on calendario.guru_validade_em_dias_antes from public, anon, authenticated, service_role;');
    expect(s).toContain("select 'guru_ofertas', o.oferta_id,");
    expect(s).toContain("select 'guru_direitos', d.id::text,");
    expect(s).toContain("select distinct 'user_access_groups', u.user_id::text || ':' || u.group_id::text,");
    expect(s).toContain("where o.data_vencimento is not null on conflict (tabela, id) do nothing;");
    // Guardado antes do bloco que muda os dados.
    expect(sql.indexOf("insert into calendario.guru_validade_em_dias_antes")).toBeLessThan(sql.indexOf('\ndo $$'));
  });

  it('só as ofertas com data perdem a data, e o fim dos direitos delas usa a mesma conta do recalcular', () => {
    const bloco = corpo(blocoDo(sql));
    expect(bloco).toContain("from calendario.guru_validade_em_dias_antes b where b.tabela = 'guru_ofertas';");
    expect(bloco).toContain('update calendario.guru_ofertas o set data_vencimento = null, atualizado_em = now() where o.oferta_id = any (v_ofertas) and o.data_vencimento is not null;');
    expect(bloco).toContain(`${junto(FIM_DO_DIREITO)} as fim`);
    expect(bloco).toContain("where d.oferta_id = any (v_ofertas) and d.status <> 'revogado'");
    // Os dias da oferta não são inventados: ficam como estavam (nulos hoje).
    expect(bloco).not.toMatch(/duracao_dias\s*=/);
  });

  it('a exceção: só a conta que ainda tem vínculo no grupo da oferta é ressincronizada', () => {
    const bloco = corpo(blocoDo(sql));
    expect(bloco).toContain('and exists (select 1 from calendario.user_access_groups u where u.user_id = d.user_id and u.group_id = o.group_id) loop perform calendario.guru_sincronizar_grupos(v_user);');
    // O porquê fica escrito: o vínculo apagado à mão em 05/10/2026.
    expect(sql).toContain('Em\n-- 05/10/2026 um admin tirou à mão o vínculo');
    expect(sql).toContain('c5a0a39a');
    // Decisão do dono (07/10/2026): a retirada à mão VALE. Os direitos de quem
    // não tem vínculo no grupo viram 'revogado', antes do recálculo, e o antes
    // guarda status e motivo para o rollback devolver.
    expect(sql).toContain('DECISÃO DO DONO (07/10/2026): a\n-- retirada VALE.');
    expect(sql).not.toContain('DECISÃO DO DONO (pendente)');
    expect(bloco).toContain("set status = 'revogado'");
    expect(bloco.indexOf("set status = 'revogado'")).toBeLessThan(bloco.indexOf('with novos as'));
    expect(sql).toContain("'status', d.status, 'motivo', d.motivo");
    expect(rollback).toContain("set status = b.valor ->> 'status',");
    // No rollback a devolução mora no bloco de dados, não dentro da função recriada.
    expect(rollback.indexOf("set status = b.valor ->> 'status',")).toBeGreaterThan(rollback.lastIndexOf('do $$'));
    expect(sql).not.toContain('Esta migração não devolve acesso que\n-- alguém tirou');
  });

  it('o cabeçalho conta as 2 ofertas e o efeito conferido', () => {
    expect(sql).toContain(MESAS);
    expect(sql).toContain(MESAS_TESTE);
    expect(sql).toContain('Os 3 direitos dessas ofertas passam a sem prazo.');
  });

  it('as mensagens de erro seguem as regras de escrita', () => {
    const todas = [...mensagens(sql), ...mensagens(rollback)];
    expect(todas).toEqual(expect.arrayContaining([
      'A validade precisa ser um número inteiro de dias, de 1 a 36500.',
      'A validade da oferta passou a ser em dias contados da compra e a data não é mais aceita. Recarregue a lista; o campo de dias chega com a atualização do site.',
    ]));
    for (const m of todas) {
      expect(m).not.toContain(TRAVESSAO);
      expect(m).not.toMatch(/, e /);
    }
  });
});

describe('o ROLLBACK', () => {
  it('as funções voltam às definições vivas, linha por linha', () => {
    expect(funcao(rollback, 'guru_oferta_salvar')).toBe(funcao(soPelaOferta, 'guru_oferta_salvar'));
    expect(funcao(rollback, 'guru_acessos_por_compras')).toBe(funcao(soPelaOferta, 'guru_acessos_por_compras'));
    expect(funcao(rollback, 'guru_recalcular_oferta')).toBe(funcao(soPelaOferta, 'guru_recalcular_oferta'));
    expect(funcao(rollback, 'guru_ofertas_do_catalogo')).toBe(funcao(antesDaVenda, 'guru_ofertas_do_catalogo'));
    expect(funcao(rollback, 'guru_ofertas_do_grupo_definir')).toBe(funcao(antesDaVenda, 'guru_ofertas_do_grupo_definir'));
  });

  it('as novas saem, a ponte volta a ser a única e os grants voltam', () => {
    const r = corpo(rollback);
    expect(r).toContain('drop function if exists calendario.guru_oferta_salvar(text, uuid, integer, boolean);');
    expect(r).toContain('drop function if exists calendario.guru_compra_do_direito(text, timestamptz);');
    expect(r).toContain('drop function if exists calendario.guru_fim_da_compra(timestamptz, integer);');
    expect(r).toContain('grant execute on function calendario.guru_oferta_salvar(text, uuid, date, boolean) to authenticated;');
    expect(r).toContain('grant execute on function calendario.guru_ofertas_do_catalogo() to authenticated, service_role;');
    expect(r).toContain('grant execute on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) to authenticated, service_role;');
    expect(r).toContain('comment on function calendario.guru_ofertas_do_grupo_definir(uuid, jsonb) is null;');
    // As funções novas saem depois de as velhas voltarem.
    expect(rollback.indexOf('drop function if exists calendario.guru_fim_da_compra'))
      .toBeGreaterThan(rollback.indexOf('create or replace function calendario.guru_ofertas_do_grupo_definir('));
  });

  it('os dados: a data volta, o fim volta ao vencimento e a mesma exceção da migração', () => {
    const bloco = corpo(blocoDo(rollback));
    expect(bloco).toContain("if to_regclass('calendario.guru_validade_em_dias_antes') is null then raise exception");
    expect(bloco).toContain("set data_vencimento = (b.valor ->> 'data_vencimento')::date, atualizado_em = now() from calendario.guru_validade_em_dias_antes b where b.tabela = 'guru_ofertas' and b.id = o.oferta_id and o.data_vencimento is null;");
    // Toda oferta que a regra nova pode ter mexido: as que tinham data e as que têm dias.
    expect(bloco).toContain('select o.oferta_id from calendario.guru_ofertas o where o.duracao_dias is not null');
    expect(bloco).toContain('calendario.guru_fim_do_vencimento(o.data_vencimento) as fim');
    expect(bloco).toContain('and exists (select 1 from calendario.user_access_groups u where u.user_id = d.user_id and u.group_id = o.group_id) loop perform calendario.guru_sincronizar_grupos(v_user);');
    expect(bloco).toContain("and d.fim is distinct from (b.valor ->> 'fim')::timestamptz;");
  });

  it('o vínculo guardado também é conferido, e a tabela do antes só sai sem diferença', () => {
    const bloco = corpo(blocoDo(rollback));
    expect(bloco).toContain("left join calendario.user_access_groups u on u.user_id = (b.valor ->> 'user_id')::uuid"
      + " and u.group_id = (b.valor ->> 'group_id')::uuid where b.tabela = 'user_access_groups'"
      + " and (u.user_id is null or u.data_fim is distinct from (b.valor ->> 'data_fim')::timestamptz);");
    expect(bloco).toContain('if v_diferentes = 0 and v_vinculos_diferentes = 0 then drop table if exists calendario.guru_validade_em_dias_antes; else raise warning');
    // A migração guarda as mesmas chaves que o rollback lê.
    expect(corpo(sql)).toContain("jsonb_build_object('user_id', u.user_id, 'group_id', u.group_id, 'data_fim', u.data_fim,");
    // Fora do bloco a tabela não sai.
    const depoisDoBloco = rollback.slice(rollback.indexOf('\n$$;', rollback.indexOf('\ndo $$')));
    expect(tirarComentarios(depoisDoBloco)).not.toContain('drop table');
  });

  it('a regra da coluna e os comentários voltam, e a tabela do antes sai no fim', () => {
    const r = corpo(rollback);
    expect(r).toContain('add constraint guru_ofertas_duracao_dias_check check (duracao_dias is null or duracao_dias > 0);');
    expect(rollback).toContain("'Último dia de acesso de TODOS que compraram esta oferta (vale até 23:59:59.999 de Brasília). Ganha de duracao_dias. Nulo = segue duracao_dias da oferta, depois do produto, depois vitalício.'");
    expect(rollback).toContain("'Quantos dias de acesso esta OFERTA dá, contados da compra. NULL = cai no prazo do produto. É dado NOSSO, digitado na tela: o Guru manda status de venda, nunca configuração de produto.'");
    expect(rollback.indexOf('drop table if exists calendario.guru_validade_em_dias_antes;'))
      .toBeGreaterThan(rollback.indexOf('\ndo $$'));
  });

  it('o cabeçalho manda voltar o processador e o site junto', () => {
    expect(rollback).toContain('publicar de novo a versão anterior do\n-- guru-processador');
  });
});
