// As etapas do funil na ordem nova e o fechamento da autopromoção.
//
// Proposta de 25/09/2026: o preço vem antes da degustação. As 7 colunas
// continuam com os mesmos ids, em outra ordem e com rótulos novos:
//   Novo lead → Cardápio e orçamento → Qualificado → Degustação ou visita
//   → Negociação → Fechado · Perdido
//
// A lista mora em dois lugares (tabela do banco e tela; a cópia do agente de
// WhatsApp saiu com ele em 30/09/2026). Aqui se prova, sem banco, que os dois
// dizem a mesma coisa, que a trava da ficha passou a ler a fase e que usuario
// e empresa ficaram só de leitura.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ETAPAS_FUNIL, etapaExigeColeta, faseDaEtapa } from '@/lib/crm';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');
const etapas = ler('supabase/migrations/20260927120000_etapas_do_funil.sql');
const papeis = ler('supabase/migrations/20260927121000_papeis_sem_autopromocao.sql');

/** As linhas do seed da tabela, na ordem em que aparecem na migração. */
function seed() {
  const bloco = etapas.slice(etapas.indexOf('insert into public.dim_etapa_funil'), etapas.indexOf('on conflict (id)'));
  return [...bloco.matchAll(/\('(\w+)',\s*'([^']+)',\s*(\d+),\s*'([\w/-]+)',\s*'(\w+)',\s*(true|false),\s*'(\w+)'/g)]
    .map((m) => ({ id: m[1], rotulo: m[2], ordem: Number(m[3]), cor: m[4], fase: m[5], opcional: m[6] === 'true', teto: m[7] }));
}

describe('a ordem nova do funil', () => {
  it('é Novo lead, Cardápio e orçamento, Qualificado, Degustação ou visita, Negociação, Fechado e Perdido', () => {
    expect(ETAPAS_FUNIL.map((e) => e.label)).toEqual([
      'Novo lead', 'Cardápio e orçamento', 'Qualificado', 'Degustação ou visita', 'Negociação', 'Fechado', 'Perdido',
    ]);
  });

  it('os ids são os mesmos de antes, então nenhum negócio muda de etapa', () => {
    expect([...ETAPAS_FUNIL.map((e) => e.value)].sort()).toEqual(
      ['fechado', 'negociacao', 'novo', 'perdido', 'proposta', 'qualificado', 'visita'],
    );
  });

  it('só Degustação ou visita é opcional', () => {
    expect(ETAPAS_FUNIL.filter((e) => e.opcional).map((e) => e.value)).toEqual(['visita']);
  });
});

describe('a tela e o banco dizem a mesma coisa', () => {
  it('o seed da tabela tem as 7 etapas na mesma ordem, rótulo, cor, fase e opcional da tela', () => {
    const banco = seed();
    expect(banco).toHaveLength(7);
    expect(banco.map((e) => e.ordem)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(banco.map((e) => ({ value: e.id, label: e.rotulo, cor: e.cor, fase: e.fase, opcional: e.opcional })))
      .toEqual(ETAPAS_FUNIL.map((e) => ({ value: e.value, label: e.label, cor: e.cor, fase: e.fase, opcional: !!e.opcional })));
  });

  it('o teto da IA segue a proposta: conduz até Qualificado, logística na degustação, calada na negociação', () => {
    expect(Object.fromEntries(seed().map((e) => [e.id, e.teto]))).toEqual({
      novo: 'conduz', proposta: 'conduz', qualificado: 'conduz',
      visita: 'logistica', negociacao: 'calada', fechado: 'chama', perdido: 'reabre',
    });
  });
});

describe('a trava da ficha lê a fase', () => {
  it('a fase de cada etapa bate com a regra', () => {
    expect(faseDaEtapa('novo')).toBe('entrada');
    expect(faseDaEtapa('fechado')).toBe('ganho');
    expect(faseDaEtapa('perdido')).toBe('perda');
    expect(faseDaEtapa('xyz')).toBeUndefined();
    expect(etapaExigeColeta('novo', 'xyz' as never)).toBe(false);
  });

  it('a migração troca o check por chave estrangeira e a função lê dim_etapa_funil', () => {
    expect(etapas).toContain('drop constraint if exists fato_lead_etapa_funil_check');
    expect(etapas).toMatch(/foreign key \(etapa_funil\) references public\.dim_etapa_funil \(id\)/);
    expect(etapas).toMatch(/foreign key \(etapa_de\) references public\.dim_etapa_funil \(id\)/);
    expect(etapas).toMatch(/foreign key \(etapa_para\) references public\.dim_etapa_funil \(id\)/);
    expect(etapas).toContain("_cobra := _fase_nova = 'venda';");
    expect(etapas).toContain("_cobra := _fase_velha in ('entrada', 'perda') and _fase_nova in ('venda', 'ganho');");
    expect(etapas).toContain('revoke execute on function public.lead_exige_coleta() from public, anon, authenticated;');
    expect(etapas).toMatch(/before insert or update of etapa_funil on public\.fato_lead/);
  });

  it('a tabela é só de leitura para quem está logado', () => {
    expect(etapas).toContain('alter table public.dim_etapa_funil enable row level security;');
    expect(etapas).toContain('revoke all on public.dim_etapa_funil from anon, authenticated;');
    expect(etapas).toContain('grant select on public.dim_etapa_funil to authenticated;');
    expect(etapas).toMatch(/create policy leitura_global on public\.dim_etapa_funil for select to authenticated using \(true\)/);
  });
});

describe('membro não vira dono', () => {
  it('usuario e empresa perdem a política FOR ALL e ficam só com leitura', () => {
    expect(papeis).toContain('drop policy if exists tenant_isolation on public.usuario;');
    expect(papeis).toContain('drop policy if exists tenant_isolation on public.empresa;');
    expect(papeis).toMatch(/create policy usuario_leitura on public\.usuario for select to authenticated/);
    expect(papeis).toMatch(/create policy empresa_leitura on public\.empresa for select to authenticated/);
    expect(papeis).not.toMatch(/on public\.(usuario|empresa) for all/);
  });

  it('a escrita pelo cliente logado sai das duas tabelas', () => {
    for (const t of ['usuario', 'empresa']) {
      expect(papeis, t).toContain(`revoke insert, update, delete, truncate, references, trigger on public.${t} from anon, authenticated;`);
      expect(papeis, t).toContain(`revoke select on public.${t} from anon;`);
    }
  });

  it('gestor é dono ou admin da equipe, e a função não fica exposta a anon', () => {
    expect(papeis).toContain("u.perfil in ('dono', 'gerente')");
    expect(papeis).toContain('revoke execute on function private.e_gestor_crm() from public, anon;');
    expect(papeis).toContain('grant execute on function private.e_gestor_crm() to authenticated;');
  });

  it('orçamento e contrato passam para as quatro políticas do CRM', () => {
    for (const p of ['crm_leitura', 'crm_escrita', 'crm_admin_leitura', 'crm_admin_escrita']) {
      expect(papeis, p).toContain(`create policy ${p} on public.%I`);
    }
    expect(papeis).toContain("array['fato_orcamento', 'orcamento_item', 'fato_contrato', 'contrato_parcela']");
  });
});

describe('as migrações seguem o padrão do projeto', () => {
  for (const [nome, sql] of [['etapas', etapas], ['papeis', papeis]] as const) {
    it(`${nome}: espera por trava antes da primeira DDL, $$ fechados e sem travessão`, () => {
      const trava = sql.indexOf("set local lock_timeout = '5s';");
      expect(trava).toBeGreaterThan(-1);
      expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|insert|do) /m));
      for (const marca of ['$fn$', '$bloco$', '$p$']) {
        expect((sql.split(marca).length - 1) % 2, marca).toBe(0);
      }
      expect(sql).not.toContain('—');
      expect(sql).not.toMatch(/^drop (table|schema)/im);
    });
  }
});
