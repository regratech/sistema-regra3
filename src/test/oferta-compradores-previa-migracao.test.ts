// A migração 20261007150000 (pedido do dono de 07/10/2026): a confirmação da
// mudança numa oferta mostra a lista de quem comprou e até quando cada um fica
// com acesso. Conferido no texto do SQL, sem banco (a função foi conferida no
// banco com as vendas reais depois de aplicada).
//
// O que importa: só admin, só leitura, e a MESMA régua dos números de
// guru_oferta_salvar (20261006230000): a mesma data da compra, a mesma conta
// do fim e o mesmo "vale", para a lista e os números baterem.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261007150000_oferta_compradores_previa.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261007150000_oferta_compradores_previa.sql');
const validade = ler('supabase/migrations/20261006230000_ofertas_validade_em_dias.sql');

/** O texto sem os comentários de linha. */
const semComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();
const codigo = junto(semComentarios(sql));

describe('migração 20261007150000: a lista de quem comprou na prévia da oferta', () => {
  it('só admin chama, e quem não é admin recebe erro de permissão', () => {
    expect(codigo).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then raise exception");
    expect(codigo).toContain("using errcode = '42501'");
    expect(codigo).toContain('revoke all on function calendario.guru_oferta_compradores_previa(text, integer) from public, anon;');
    expect(codigo).toContain('grant execute on function calendario.guru_oferta_compradores_previa(text, integer) to authenticated, service_role;');
  });

  it('só lê: nenhum insert, update ou delete, e a função é stable', () => {
    expect(codigo).not.toMatch(/\b(insert into|update calendario|delete from)\b/i);
    expect(codigo).toMatch(/\bstable\b/);
    expect(codigo).toContain('security definer');
    expect(codigo).toContain("set search_path to 'calendario', 'public'");
  });

  it('a mesma régua de guru_oferta_salvar: data da compra, conta do fim e vendas pagas da oferta', () => {
    const dataDaCompra = 'coalesce(v.confirmada_em, v.criada_em, v.importado_em)';
    expect(codigo).toContain(`calendario.guru_fim_da_compra(${dataDaCompra}, p_duracao_dias)`);
    expect(junto(semComentarios(validade))).toContain(`calendario.guru_fim_da_compra(${dataDaCompra}, p_duracao_dias)`);
    expect(codigo).toContain('where v.oferta_id = p_oferta_id and v.pagou and v.comprador_id is not null');
    // Vale quando algum fim é nulo (sem prazo) ou ainda está no futuro, igual ao
    // "vale" que conta compradores_prazo_acabado.
    expect(codigo).toContain('bool_or(x.fim_da_compra is null or x.fim_da_compra > now())');
    expect(junto(semComentarios(validade))).toContain('bool_or(x.fim is null or x.fim > now()) as vale');
  });

  it('quem comprou mais de uma vez: a compra mais recente e o maior fim, sem prazo se algum for', () => {
    expect(codigo).toContain('max(x.compra) as ultima_compra');
    expect(codigo).toContain('case when bool_or(x.fim_da_compra is null) then null::timestamptz else max(x.fim_da_compra) end as fim_maior');
    expect(codigo).toContain('group by x.comprador');
  });

  it('valida os dias como a gravação e ordena quem tem acesso primeiro', () => {
    expect(codigo).toContain('p_duracao_dias is not null and (p_duracao_dias < 1 or p_duracao_dias > 36500)');
    expect(codigo).toContain('order by p.dentro desc, p.fim_maior desc nulls first, p.ultima_compra desc, p.comprador');
  });

  it('o ROLLBACK só derruba a função', () => {
    const r = junto(semComentarios(rollback));
    expect(r).toContain('drop function if exists calendario.guru_oferta_compradores_previa(text, integer);');
    expect(r).not.toMatch(/\b(delete|update|insert)\b/i);
  });
});

// A correção do mesmo dia (revisão de 07/10/2026), antes de o site usar.
const porPessoa = ler('supabase/migrations/20261007160000_oferta_compradores_previa_por_pessoa.sql');
const rollbackPorPessoa = ler('supabase/migrations/ROLLBACK-20261007160000_oferta_compradores_previa_por_pessoa.sql');
const codigo2 = junto(semComentarios(porPessoa));

describe('migração 20261007160000: uma linha por pessoa, direito retirado não vale', () => {
  it('a mesma porta: só admin, só leitura, grants iguais', () => {
    expect(codigo2).toContain("if not calendario.has_role(auth.uid(), 'admin'::calendario.app_role) then raise exception");
    expect(codigo2).toMatch(/\bstable\b/);
    expect(codigo2).not.toMatch(/\b(insert into|update calendario|delete from)\b/i);
    expect(codigo2).toContain('revoke all on function calendario.guru_oferta_compradores_previa(text, integer) from public, anon;');
    expect(codigo2).toContain('grant execute on function calendario.guru_oferta_compradores_previa(text, integer) to authenticated, service_role;');
  });

  it('o retorno muda, então a função é derrubada e criada de novo', () => {
    expect(codigo2.indexOf('drop function if exists calendario.guru_oferta_compradores_previa(text, integer);'))
      .toBeLessThan(codigo2.indexOf('create function calendario.guru_oferta_compradores_previa('));
    expect(codigo2).toContain('vale_antes boolean');
    expect(codigo2).toContain('chave text');
  });

  it('agrupa pela pessoa (e-mail, como guru_acessos_por_compras), e não pelo comprador_id', () => {
    expect(codigo2).toContain("coalesce(nullif(c.email_norm, ''), 'id:' || v.comprador_id) as pessoa");
    expect(codigo2).toContain('group by x.pessoa');
    expect(codigo2).not.toContain('group by x.comprador_id');
  });

  it('direito revogado não vale: nem agora, nem antes, nem no fim', () => {
    expect(codigo2).toContain("and d.status = 'revogado'");
    expect(codigo2).toContain('d.origem_id = v.transacao_id');
    expect(codigo2).toContain('bool_or(not x.revogado and (x.fim_da_compra is null or x.fim_da_compra > now())) as dentro');
    expect(codigo2).toContain('bool_or(not x.revogado and (x.fim_antes is null or x.fim_antes > now())) as dentro_antes');
    expect(codigo2).toContain('max(x.fim_da_compra) filter (where not x.revogado)');
  });

  it('o "antes" é a validade gravada agora na oferta, com a mesma conta do fim', () => {
    expect(codigo2).toContain('select o.duracao_dias into v_dias_antes from calendario.guru_ofertas o where o.oferta_id = p_oferta_id;');
    expect(codigo2).toContain('calendario.guru_fim_da_compra(coalesce(v.confirmada_em, v.criada_em, v.importado_em), v_dias_antes) as fim_antes');
  });

  it('o ROLLBACK volta a versão de 20261007150000, linha por linha', () => {
    const r = junto(semComentarios(rollbackPorPessoa));
    const v1 = junto(semComentarios(sql.slice(sql.indexOf('create or replace function calendario.guru_oferta_compradores_previa'))));
    expect(r).toContain('drop function if exists calendario.guru_oferta_compradores_previa(text, integer);');
    expect(r).toContain(v1);
  });
});
