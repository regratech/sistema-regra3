// Minha equipe: todo membro tem e-mail (pedido do dono, 28/09/2026). A regra
// da tela (conferirEmailDoMembro) e a trava do banco (migração 20260928200000).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { conferirEmailDoMembro } from '@/lib/membro-email';

const EQUIPE = [
  { id: 'm1', name: 'Patrícia Nogueira', email: 'patricia.nogueira@demo.regra3.com.br' },
  { id: 'm2', name: 'Rafael Drummond', email: 'Rafael@Buffet.com.br ' },
  { id: 'm3', name: 'Sem e-mail', email: null },
];

describe('conferirEmailDoMembro', () => {
  it('vazio não passa', () => {
    expect(conferirEmailDoMembro('', EQUIPE)).toEqual({ ok: false, mensagem: 'Informe o e-mail do membro' });
    expect(conferirEmailDoMembro('   ', EQUIPE).ok).toBe(false);
  });

  it('fora do formato não passa, com a frase do problema', () => {
    const r = conferirEmailDoMembro('joana.buffet.com.br', EQUIPE);
    expect(r.ok).toBe(false);
    expect('mensagem' in r ? r.mensagem : '').toMatch(/@/);
  });

  it('grava minúsculo e sem espaço', () => {
    expect(conferirEmailDoMembro('  Joana@Buffet.com.BR ', EQUIPE)).toEqual({ ok: true, email: 'joana@buffet.com.br' });
  });

  it('o e-mail fictício das pessoas de demonstração é aceito (a ficha delas precisa salvar)', () => {
    expect(conferirEmailDoMembro('sandra.vilela@demo.regra3.com.br', EQUIPE))
      .toEqual({ ok: true, email: 'sandra.vilela@demo.regra3.com.br' });
  });

  it('um e-mail só por equipe, sem ligar para maiúscula', () => {
    const r = conferirEmailDoMembro('rafael@buffet.com.br', EQUIPE);
    expect(r).toEqual({ ok: false, mensagem: 'Rafael Drummond já está na equipe com esse e-mail' });
  });

  it('na edição, o próprio e-mail não conta como repetido', () => {
    expect(conferirEmailDoMembro('rafael@buffet.com.br', EQUIPE, 'm2')).toEqual({ ok: true, email: 'rafael@buffet.com.br' });
  });
});

describe('a migração do e-mail do membro', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20260928200000_membro_com_email.sql'), 'utf8')
    .replace(/\r\n/g, '\n');

  it('põe o e-mail fictício antes de ligar a trava, no domínio do próprio Regra 3', () => {
    const preenche = sql.indexOf("|| '@demo.regra3.com.br'");
    expect(preenche).toBeGreaterThan(-1);
    expect(preenche).toBeLessThan(sql.indexOf('create trigger trg_membro_exige_email'));
    expect(preenche).toBeLessThan(sql.indexOf('create unique index if not exists uq_members_email_por_dono'));
  });

  it('membro novo com e-mail, quem tem não fica sem, e um só por equipe', () => {
    expect(sql).toContain("raise exception 'Informe o e-mail do membro'");
    expect(sql).toContain("raise exception 'O e-mail do membro não pode ficar vazio'");
    expect(sql).toContain('before insert or update of email on calendario.members');
    expect(sql).toContain('on calendario.members (owner_id, lower(btrim(email)))');
    expect(sql).toContain("revoke execute on function calendario.membro_exige_email() from public, anon, authenticated;");
    expect(sql).not.toContain('—');
    expect(sql.indexOf("set local lock_timeout = '5s';")).toBeLessThan(sql.indexOf('update calendario.members'));
  });
});
