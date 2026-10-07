// A migração 20261007170000 (pedido do dono de 07/10/2026): "tira essa regra de
// retirado à mão e impossibilita isso, tem que ser pelo grupo de acesso".
// Conferido no texto dos dois SQL, sem banco (o efeito foi simulado só com
// SELECT no banco: 2 direitos voltam, 1 conta ganha Organização 2026 sem prazo,
// a sincronização nova dá 0 diferenças hoje).
//
// O que importa: o gatilho recusa as três mexidas à mão no vínculo de compra
// (apagar, mudar, criar) só para quem chega pela API; a linha manual que carrega
// compra valendo também não sai nem encurta abaixo da compra; o resto da linha
// manual passa livre; a base da compra fica só de leitura pela API; a
// sincronização nunca deixa a linha manual abaixo da compra; os dados voltam só
// pelo motivo exato da retirada à mão (o reembolso fica), com a mesma conta de
// guru_recalcular_oferta e a sincronização; o antes fica guardado e o ROLLBACK
// devolve sem apagar dado.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20261007170000_acesso_de_compra_so_pela_oferta.sql');
const rollback = ler('supabase/migrations/ROLLBACK-20261007170000_acesso_de_compra_so_pela_oferta.sql');
const validade = ler('supabase/migrations/20261006230000_ofertas_validade_em_dias.sql');
const soPelaOferta = ler('supabase/migrations/20260916120000_acesso_so_pela_oferta.sql');

/** O texto sem os comentários de linha. */
const semComentarios = (t: string) => t.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
const junto = (s: string) => s.replace(/\s+/g, ' ').trim();
const codigo = junto(semComentarios(sql));
const codigoRollback = junto(semComentarios(rollback));
const codigoSoPelaOferta = junto(semComentarios(soPelaOferta));

/** Do início indicado até o primeiro fechamento de corpo ($$;) depois dele. */
function trecho(texto: string, inicio: string): string {
  const i = texto.indexOf(inicio);
  expect(i, `não achei "${inicio}"`).toBeGreaterThanOrEqual(0);
  const fim = texto.indexOf('$$;', i);
  expect(fim).toBeGreaterThan(i);
  return texto.slice(i, fim + 3);
}

const SYNC = 'create or replace function calendario.guru_sincronizar_grupos(p_user_id uuid)';

const gatilho = trecho(codigo, 'create or replace function calendario.trava_vinculo_de_compra()');
const ajudante = trecho(codigo, 'create or replace function private.acesso_de_compra_no_grupo(');
const dados = trecho(codigo, 'do $$');
const syncNova = trecho(codigo, SYNC);
const syncAntiga = trecho(codigoSoPelaOferta, SYNC);
const syncDoRollback = trecho(codigoRollback, SYNC);

const MOTIVO = 'Grupo retirado à mão em 05/10/2026; a retirada vale (decisão do dono, 07/10/2026)';
const CONTA = 'c5a0a39a-33d4-47c4-bca9-69a97726a5c0';
const MENSAGEM =
  'O acesso que veio de compra só muda pelo grupo de acesso e pela validade da oferta, em Configurações, Grupos de acesso, Ofertas.';
const MENSAGEM_MANUAL =
  'Esta pessoa também tem este grupo por compra: ele não sai à mão e o prazo não fica antes do fim da compra. O acesso de compra só muda pelo grupo de acesso e pela validade da oferta, em Configurações, Grupos de acesso, Ofertas.';
const BASE_DA_COMPRA = ['guru_direitos', 'guru_vendas', 'guru_eventos', 'guru_objeto', 'guru_compradores'];

describe('migração 20261007170000: o gatilho que trava o acesso de compra', { timeout: 20_000 }, () => {
  it('roda antes de inserir, mudar ou apagar, linha por linha, em user_access_groups', () => {
    expect(codigo).toContain('drop trigger if exists trava_vinculo_de_compra on calendario.user_access_groups;');
    expect(codigo).toContain(
      'create trigger trava_vinculo_de_compra before insert or update or delete on calendario.user_access_groups for each row execute function calendario.trava_vinculo_de_compra();',
    );
  });

  it('é invoker com search_path fixo e só olha quem chega pela API', () => {
    expect(gatilho).toContain('returns trigger language plpgsql security invoker');
    expect(gatilho).toContain("set search_path to ''");
    expect(gatilho).not.toContain('security definer');
    expect(gatilho).toContain("if current_user in ('authenticated', 'anon') then");
    // Nada de session_user nem auth.uid(): a sincronização (definer) roda como postgres.
    expect(gatilho).not.toMatch(/session_user|auth\.uid\(\)/);
  });

  it('recusa apagar e mudar linha de compra (inclusive para virar manual)', () => {
    expect(gatilho).toContain("if tg_op in ('UPDATE', 'DELETE') then if old.origem = 'guru' then v_recusa := true; end if; end if;");
  });

  it('recusa criar linha de compra à mão ou transformar manual em compra', () => {
    expect(gatilho).toContain("if tg_op in ('INSERT', 'UPDATE') then if new.origem = 'guru' then v_recusa := true; end if; end if;");
  });

  it('a recusa da linha de compra é erro 42501 com a mensagem curta, de dentro do bloco da API', () => {
    expect(gatilho).toContain(`if v_recusa then raise exception '${MENSAGEM}' using errcode = '42501'; end if;`);
    // A recusa só acontece dentro do if do current_user.
    const api = gatilho.indexOf("if current_user in ('authenticated', 'anon') then");
    expect(api).toBeLessThan(gatilho.indexOf("if tg_op in ('UPDATE', 'DELETE')"));
    // As duas recusas e o fim do bloco da API vêm antes do retorno da linha.
    expect(gatilho).toContain("using errcode = '42501'; end if; end if; end if; if tg_op = 'DELETE' then return old;");
    expect(gatilho.match(/raise exception/g)).toHaveLength(2);
    expect(gatilho.match(/using errcode = '42501'/g)).toHaveLength(2);
  });

  it('a linha manual que carrega compra valendo não sai, não troca de conta ou grupo e não fica antes do fim da compra', () => {
    // Depois da recusa da linha de compra: daqui para baixo a linha é manual.
    const manual = gatilho.indexOf('from private.acesso_de_compra_no_grupo(old.user_id, old.group_id) c;');
    expect(manual).toBeGreaterThan(gatilho.indexOf(`raise exception '${MENSAGEM}'`));
    expect(gatilho).toContain(
      "if tg_op in ('UPDATE', 'DELETE') then select c.tem_compra, c.fim into v_tem_compra, v_fim_compra from private.acesso_de_compra_no_grupo(old.user_id, old.group_id) c;",
    );
    // Só a compra que ainda vale: sem prazo ou com fim no futuro.
    expect(gatilho).toContain('if coalesce(v_tem_compra, false) and (v_fim_compra is null or v_fim_compra > now()) then');
    // Apagar: recusa.
    expect(gatilho).toContain("if tg_op = 'DELETE' then v_recusa := true;");
    // Mudar de conta ou de grupo: recusa.
    expect(gatilho).toContain('elsif new.user_id is distinct from old.user_id or new.group_id is distinct from old.group_id then v_recusa := true;');
    // Prazo antes do fim da compra (ou qualquer prazo, se a compra é sem prazo): recusa. Sem prazo passa.
    expect(gatilho).toContain('elsif new.data_fim is not null and (v_fim_compra is null or new.data_fim < v_fim_compra) then v_recusa := true;');
    expect(gatilho).toContain(`if v_recusa then raise exception '${MENSAGEM_MANUAL}' using errcode = '42501'; end if;`);
    // Criar linha manual não consulta a compra (a chave da tabela já impede a segunda linha).
    expect(gatilho.indexOf("if tg_op in ('UPDATE', 'DELETE') then select c.tem_compra")).toBeGreaterThan(
      gatilho.indexOf("if tg_op in ('INSERT', 'UPDATE') then if new.origem = 'guru'"),
    );
  });

  it('o resto da linha manual passa livre e a linha volta sem mudança', () => {
    expect(gatilho).not.toContain("'manual'");
    expect(gatilho).toContain("if tg_op = 'DELETE' then return old; end if; return new; end;");
    // O gatilho não mexe em nenhuma coluna da linha.
    expect(gatilho).not.toMatch(/\b(new|old)\.[a-z_]+\s*:=/);
  });

  it('a compra no grupo vem de uma função definer com os mesmos direitos da sincronização', () => {
    expect(ajudante).toContain('out tem_compra boolean, out fim timestamptz ) language sql stable security definer');
    expect(ajudante).toContain("set search_path to ''");
    expect(ajudante).toContain('select count(*) > 0, case when bool_or(d.fim is null) then null else max(d.fim) end');
    expect(ajudante).toContain('from calendario.guru_direitos d join calendario.guru_ofertas o on o.oferta_id = d.oferta_id');
    expect(ajudante).toContain("and d.status in ('ativo', 'carencia', 'em_risco')");
    expect(syncNova).toContain("and d.status in ('ativo','carencia','em_risco')");
    expect(ajudante).toContain('where d.user_id = p_user_id and o.group_id = p_group_id');
    // Só responde ao admin logado ou a quem não chega pela API.
    expect(ajudante).toContain("and (auth.uid() is null or calendario.has_role(auth.uid(), 'admin'::calendario.app_role));");
    // O gatilho invoker roda como authenticated: precisa de EXECUTE; anon e public não.
    expect(codigo).toContain('revoke execute on function private.acesso_de_compra_no_grupo(uuid, uuid) from public, anon;');
    expect(codigo).toContain('grant execute on function private.acesso_de_compra_no_grupo(uuid, uuid) to authenticated;');
    // Vem antes do gatilho que a usa.
    expect(codigo.indexOf('create or replace function private.acesso_de_compra_no_grupo(')).toBeLessThan(
      codigo.indexOf('create trigger trava_vinculo_de_compra'),
    );
  });

  it('a função de gatilho não fica com EXECUTE para a API, como acao_trava_do_admin', () => {
    expect(codigo).toContain('revoke execute on function calendario.trava_vinculo_de_compra() from public;');
    expect(codigo).toContain('revoke execute on function calendario.trava_vinculo_de_compra() from anon;');
    expect(codigo).toContain('revoke execute on function calendario.trava_vinculo_de_compra() from authenticated;');
  });

  it('não mexe na RLS, nos outros gatilhos nem na regra do reembolso', () => {
    expect(codigo).not.toMatch(/\b(create|drop|alter) policy\b/);
    expect(codigo).not.toContain('trg_registrar_acesso');
    expect(codigo).not.toContain('user_access_groups_touch');
    expect(codigo).not.toMatch(/function calendario\.guru_acessos_por_compras/);
    expect(codigo).not.toContain('direito_revogado');
  });
});

describe('migração 20261007170000: a base da compra só de leitura pela API', { timeout: 20_000 }, () => {
  it('tira insert, update e delete de authenticated e anon nas 5 tabelas, sem tocar no select', () => {
    for (const t of BASE_DA_COMPRA) {
      expect(codigo).toMatch(new RegExp(`revoke insert, update, delete on calendario\\.${t} from authenticated, anon;`));
    }
    expect(codigo).not.toMatch(/revoke [a-z, ]*select[a-z, ]* on calendario\.guru_/);
    // A oferta continua: mudar a oferta é o caminho certo.
    expect(codigo).not.toMatch(/on calendario\.guru_ofertas from/);
  });

  it('o ROLLBACK devolve os mesmos grants, só para authenticated', () => {
    for (const t of BASE_DA_COMPRA) {
      expect(codigoRollback).toMatch(new RegExp(`grant insert, update, delete on calendario\\.${t} to authenticated;`));
    }
    expect(codigoRollback).not.toMatch(/\bto [a-z, ]*\banon\b/);
  });
});

describe('migração 20261007170000: a sincronização nunca deixa a linha manual abaixo da compra', { timeout: 20_000 }, () => {
  it('a linha manual fica com o maior entre o prazo dela e o fim de todas as compras', () => {
    expect(syncNova).toContain(
      "'data_fim', case when not tem_manual then df when manual_vitalicio or df is null then null else greatest(manual_fim, df) end,",
    );
    // Sai a regra das compras posteriores à última mudança da linha manual.
    expect(syncNova).not.toMatch(/n_novos|novos_vitalicio|df_novos|u\.updated_at/);
  });

  it('o resto é igual à de 20260916120000, linha por linha', () => {
    const esperado = syncAntiga
      .replace(
        "'data_fim', case when not tem_manual then df when manual_vitalicio then null when n_novos = 0 then manual_fim when novos_vitalicio then null else greatest(manual_fim, df_novos) end,",
        "'data_fim', case when not tem_manual then df when manual_vitalicio or df is null then null else greatest(manual_fim, df) end,",
      )
      .replace(
        'max(u.data_fim) as manual_fim, count(*) filter (where d.criado_em > u.updated_at) as n_novos, coalesce(bool_or(d.fim is null) filter (where d.criado_em > u.updated_at), false) as novos_vitalicio, max(d.fim) filter (where d.criado_em > u.updated_at) as df_novos from',
        'max(u.data_fim) as manual_fim from',
      );
    expect(esperado).not.toBe(syncAntiga);
    expect(syncNova).toBe(esperado);
  });

  it('com os mesmos grants e antes dos dados (a conta é sincronizada já com a regra nova)', () => {
    expect(codigo).toContain('revoke all on function calendario.guru_sincronizar_grupos(uuid) from public, anon;');
    expect(codigo).toContain('grant execute on function calendario.guru_sincronizar_grupos(uuid) to authenticated, service_role;');
    expect(codigo.indexOf(SYNC)).toBeLessThan(codigo.indexOf('do $$'));
  });
});

describe('migração 20261007170000: a retirada à mão deixa de valer', { timeout: 20_000 }, () => {
  it('o antes fica numa tabela própria, fechada, gravada antes de mudar', () => {
    expect(codigo).toContain('create table if not exists private.acesso_de_compra_antes_20261007 (');
    expect(codigo).toContain('direito_id uuid primary key');
    expect(codigo).toContain('alter table private.acesso_de_compra_antes_20261007 enable row level security;');
    expect(codigo).toContain('revoke all on private.acesso_de_compra_antes_20261007 from public, anon, authenticated, service_role;');
    expect(codigo).toContain(
      'insert into private.acesso_de_compra_antes_20261007 (direito_id, user_id, oferta_id, status, motivo, fim) select d.id, d.user_id, d.oferta_id, d.status, d.motivo, d.fim from calendario.guru_direitos d',
    );
    expect(codigo).toContain('on conflict (direito_id) do nothing;');
    expect(codigo.indexOf('insert into private.acesso_de_compra_antes_20261007')).toBeLessThan(codigo.indexOf('do $$'));
  });

  it('filtra pela conta, pelo revogado e pelo motivo EXATO da retirada à mão (o reembolso fica)', () => {
    const filtro = `where d.user_id = '${CONTA}' and d.status = 'revogado' and d.motivo = '${MOTIVO}'`;
    // No backup e no update, o mesmo filtro.
    expect(codigo.split(filtro)).toHaveLength(3);
    expect(dados).toContain(filtro);
    // O motivo é o mesmo texto que a 20261006230000 gravou.
    expect(validade).toContain(`motivo = '${MOTIVO}'`);
    // Nada de like, ilike ou filtro mais largo no motivo.
    expect(codigo).not.toMatch(/motivo\s+(i?like|~)/i);
    // Só volta o que foi guardado.
    expect(dados).toContain('join private.acesso_de_compra_antes_20261007 b on b.direito_id = d.id');
  });

  it('volta a ativo, motivo nulo, fim pela conta de guru_recalcular_oferta', () => {
    const conta = 'calendario.guru_fim_da_compra( calendario.guru_compra_do_direito(d.origem_id, d.inicio), o.duracao_dias) as fim';
    expect(dados).toContain(conta);
    expect(dados).toContain('left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id');
    // A mesma conta, com o mesmo join, na guru_recalcular_oferta viva (20261006230000, seção 4).
    const recalcular = junto(semComentarios(validade.slice(
      validade.indexOf('create or replace function calendario.guru_recalcular_oferta'),
      validade.indexOf('comment on function calendario.guru_recalcular_oferta'),
    )));
    expect(recalcular).toContain(conta);
    expect(recalcular).toContain('left join calendario.guru_ofertas o on o.oferta_id = d.oferta_id');
    expect(dados).toContain("set status = 'ativo', motivo = null, fim = n.fim, atualizado_em = now() from novos n where d.id = n.id");
  });

  it('sincroniza cada conta afetada e avisa quantos direitos e contas', () => {
    expect(dados).toContain('returning d.user_id');
    expect(dados).toContain("coalesce(array_agg(distinct v.user_id), '{}')");
    expect(dados).toContain('foreach v_user in array v_users loop perform calendario.guru_sincronizar_grupos(v_user);');
    expect(dados.indexOf('update calendario.guru_direitos')).toBeLessThan(dados.indexOf('perform calendario.guru_sincronizar_grupos'));
    expect(dados).toContain("raise notice 'acesso_de_compra_so_pela_oferta: % direitos voltaram a valer, % contas sincronizadas', v_direitos, v_contas;");
  });

  it('não apaga nada nem mexe em user_access_groups direto (só a sincronização mexe)', () => {
    const foraDaSync = codigo.replace(syncNova, '');
    expect(foraDaSync).not.toMatch(/\bdelete from\b/);
    expect(foraDaSync).not.toMatch(/\b(insert into|update|delete from) calendario\.user_access_groups\b/);
    expect(foraDaSync).not.toMatch(/\b(drop table|truncate)\b/);
    // Na sincronização, o delete continua só nas linhas de compra.
    expect(syncNova).toContain("delete from calendario.user_access_groups uag where uag.user_id = p_user_id and uag.origem = 'guru'");
  });
});

describe('ROLLBACK-20261007170000', { timeout: 20_000 }, () => {
  it('derruba o gatilho, a função dele e a função da compra no grupo', () => {
    expect(codigoRollback).toContain('drop trigger if exists trava_vinculo_de_compra on calendario.user_access_groups;');
    expect(codigoRollback).toContain('drop function if exists calendario.trava_vinculo_de_compra();');
    expect(codigoRollback).toContain('drop function if exists private.acesso_de_compra_no_grupo(uuid, uuid);');
  });

  it('volta a sincronização de 20260916120000 igual, com os mesmos grants, antes dos dados', () => {
    expect(syncDoRollback).toBe(syncAntiga);
    expect(codigoRollback).toContain('revoke all on function calendario.guru_sincronizar_grupos(uuid) from public, anon;');
    expect(codigoRollback).toContain('grant execute on function calendario.guru_sincronizar_grupos(uuid) to authenticated, service_role;');
    expect(codigoRollback.indexOf(SYNC)).toBeLessThan(codigoRollback.indexOf('do $$'));
  });

  it('devolve status, motivo e fim guardados, só ao direito que não está revogado agora', () => {
    expect(codigoRollback).toContain("if to_regclass('private.acesso_de_compra_antes_20261007') is null then");
    expect(codigoRollback).toContain(
      'update calendario.guru_direitos d set status = b.status, motivo = b.motivo, fim = b.fim, atualizado_em = now() from private.acesso_de_compra_antes_20261007 b where b.direito_id = d.id and d.status is distinct from b.status',
    );
  });

  it('ressincroniza toda conta guardada depois de devolver', () => {
    expect(codigoRollback).toContain(
      'for v_user in select distinct b.user_id from private.acesso_de_compra_antes_20261007 b loop perform calendario.guru_sincronizar_grupos(v_user);',
    );
    const dadosRollback = trecho(codigoRollback, 'do $$');
    expect(dadosRollback.indexOf('update calendario.guru_direitos')).toBeLessThan(
      dadosRollback.indexOf('perform calendario.guru_sincronizar_grupos'),
    );
  });

  it('só apaga a tabela do antes, no fim e só quando tudo voltou igual', () => {
    const foraDaSync = codigoRollback.replace(syncDoRollback, '');
    expect(foraDaSync).not.toMatch(/\bdelete from\b/);
    expect(codigoRollback).not.toMatch(/\btruncate\b/);
    expect(codigoRollback.match(/drop table/g)).toHaveLength(1);
    expect(codigoRollback).toContain('if v_diferentes = 0 then drop table if exists private.acesso_de_compra_antes_20261007; else raise warning');
    expect(codigoRollback).toContain('or d.status is distinct from b.status or d.motivo is distinct from b.motivo or d.fim is distinct from b.fim');
    expect(codigoRollback.indexOf('drop table')).toBeGreaterThan(codigoRollback.lastIndexOf('perform calendario.guru_sincronizar_grupos'));
  });
});

describe('regras de escrita nos dois arquivos', { timeout: 20_000 }, () => {
  it('sem travessão', () => {
    expect(sql).not.toContain('—');
    expect(rollback).not.toContain('—');
  });

  it('o cabeçalho explica a decisão, o que fica e a ordem com o site', () => {
    expect(sql).toContain('O PEDIDO: "tira essa regra de retirado à mão e impossibilita isso, tem que\n-- ser pelo grupo de acesso".');
    expect(sql).toContain('A DECISÃO DE 07/10/2026');
    expect(sql).toContain('A compra que mora numa linha manual também fica travada.');
    expect(sql).toContain('A base da compra fica só de leitura pela API');
    expect(sql).toContain('O QUE FICA COMO ESTAVA');
    expect(sql).toContain('ORDEM COM O SITE: esta migração antes do site novo.');
    expect(sql).toContain('EFEITO HOJE (simulado só com SELECT em 07/10/2026)');
  });
});
