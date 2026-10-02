// A ficha do primeiro contato e a trava de "Novo lead".
//
// Decisões do dono em 23/09/2026: a coleta das duas planilhas do método entra
// como ficha do negócio, quase tudo opcional, e OITO campos seguram o cartão
// em "Novo lead". A regra vale no banco (public.lead_exige_coleta); a mesma
// lista existe no TS só para a tela avisar antes.
//
// Aqui se prova, sem banco:
//   1. a lista que falta é a mesma nos dois lugares, na mesma ordem;
//   2. perder o negócio e voltar para "Novo lead" nunca dependem da ficha;
//   3. a migração tem as quatro políticas de RLS, o gatilho e os revokes;
//   4. a máscara de hora do campo novo.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { coletaFaltando, etapaExigeColeta, type EtapaFunil } from '@/lib/crm';
import { mascaraHora, horaCompleta, horaCurta } from '@/lib/hora';

const RAIZ = process.cwd();
const ler = (caminho: string) => readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260923120000_ficha_do_lead.sql');
const reforco = ler('supabase/migrations/20260923140000_ficha_do_lead_reforco.sql');

// A lista de hoje (28/09/2026): o término entrou e o tema saiu. A de 23/09 é a
// que está escrita na migração daquele dia, conferida lá embaixo.
const OITO = [
  'tipo de evento', 'data desejada', 'convidados', 'local',
  'cidade', 'horário de início', 'horário de término', 'tipo de serviço',
];
const OITO_DE_23_09 = [
  'tipo de evento', 'data desejada', 'convidados', 'local',
  'cidade', 'horário de início', 'tema ou referência', 'tipo de serviço',
];

const leadCheio = {
  tipo_evento_id: 'tipo-1',
  data_desejada: '2026-12-05',
  pax_estimado: 120,
  local_evento: 'Chácara do tio',
};
const fichaCheia = {
  cidade: 'Campinas',
  hora_inicio: '19:30',
  hora_fim: '23:30',
  tipo_servico: ['Empratado'],
};

describe('coletaFaltando: o que segura o cartão em Novo lead', () => {
  it('negócio vazio devolve os oito campos, na ordem da ficha', () => {
    expect(coletaFaltando(
      { tipo_evento_id: null, data_desejada: null, pax_estimado: null, local_evento: null },
      null,
    )).toEqual(OITO);
  });

  it('tudo preenchido não falta nada', () => {
    expect(coletaFaltando(leadCheio, fichaCheia)).toEqual([]);
  });

  it('espaço em branco não conta como preenchido', () => {
    expect(coletaFaltando({ ...leadCheio, local_evento: '   ' }, { ...fichaCheia, cidade: ' ' }))
      .toEqual(['local', 'cidade']);
  });

  it('zero convidado não é convidado', () => {
    expect(coletaFaltando({ ...leadCheio, pax_estimado: 0 }, fichaCheia)).toEqual(['convidados']);
  });

  it('lista de tipo de serviço vazia falta', () => {
    expect(coletaFaltando(leadCheio, { ...fichaCheia, tipo_servico: [] })).toEqual(['tipo de serviço']);
  });

  it('hora pela metade não conta como preenchida', () => {
    // O banco grava nulo quando a hora não fecha: a tela tem de cobrar igual,
    // senão libera o cartão e o banco recusa depois.
    expect(coletaFaltando(leadCheio, { ...fichaCheia, hora_inicio: '19:' })).toEqual(['horário de início']);
    expect(coletaFaltando(leadCheio, { ...fichaCheia, hora_inicio: '19:30:00' })).toEqual([]);
    expect(coletaFaltando(leadCheio, { ...fichaCheia, hora_fim: '23:' })).toEqual(['horário de término']);
  });

  it('o término é obrigatório e o tema não (pedido de 28/09/2026)', () => {
    expect(coletaFaltando(leadCheio, { ...fichaCheia, hora_fim: null })).toEqual(['horário de término']);
    expect(coletaFaltando(leadCheio, { ...fichaCheia, tema: '' } as typeof fichaCheia)).toEqual([]);
  });

  it('ficha que ainda não existe conta como tudo vazio nela', () => {
    expect(coletaFaltando(leadCheio, undefined))
      .toEqual(['cidade', 'horário de início', 'horário de término', 'tipo de serviço']);
  });
});

describe('etapaExigeColeta: onde a trava vale', () => {
  const depois: EtapaFunil[] = ['proposta', 'qualificado', 'visita', 'negociacao', 'fechado'];

  it('voltar do Perdido para uma etapa de venda também exige, como no banco', () => {
    for (const p of depois) expect(etapaExigeColeta('perdido', p), p).toBe(true);
    expect(etapaExigeColeta('perdido', 'novo')).toBe(false);
  });

  it('sair de Novo lead para qualquer etapa de venda exige', () => {
    for (const p of depois) expect(etapaExigeColeta('novo', p), p).toBe(true);
  });

  it('perder o negócio nunca exige', () => {
    expect(etapaExigeColeta('novo', 'perdido')).toBe(false);
  });

  it('voltar para Novo lead (ou ficar) não exige', () => {
    expect(etapaExigeColeta('novo', 'novo')).toBe(false);
    expect(etapaExigeColeta('qualificado', 'novo')).toBe(false);
  });

  it('quem já saiu de Novo lead anda livre', () => {
    expect(etapaExigeColeta('qualificado', 'proposta')).toBe(false);
    expect(etapaExigeColeta('proposta', 'fechado')).toBe(false);
  });
});

describe('migração 20260923120000: a ficha no banco', () => {
  it('os pares de $$ fecham, não há travessão e a espera por trava vem antes da primeira DDL', () => {
    expect((sql.match(/\$fn\$/g) ?? []).length % 2).toBe(0);
    expect(sql).not.toContain('—');
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create) /m));
    expect(sql).not.toMatch(/^drop (table|schema)/im);
  });

  it('a tabela repete as quatro políticas de RLS do funil', () => {
    for (const p of ['crm_leitura', 'crm_escrita', 'crm_admin_leitura', 'crm_admin_escrita']) {
      expect(sql, p).toContain(`create policy ${p} on public.lead_ficha`);
    }
    expect(sql).toContain('alter table public.lead_ficha enable row level security');
    expect(sql).toContain('grant select, insert, update, delete on public.lead_ficha to authenticated');
  });

  it('a ficha morre junto com o negócio e pertence a uma empresa', () => {
    expect(sql).toMatch(/lead_id\s+uuid primary key references public\.fato_lead\(id\) on delete cascade/);
    expect(sql).toMatch(/empresa_id\s+uuid not null references public\.empresa\(id\)/);
  });

  it('o gatilho roda na troca de etapa e as funções não viram RPC', () => {
    expect(sql).toMatch(/before update of etapa_funil on public\.fato_lead/);
    expect(sql).toContain('revoke execute on function public.lead_exige_coleta() from public, anon, authenticated;');
    expect(sql).toContain('revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text) from public, anon;');
    expect(sql).toContain("set search_path to 'public'");
  });

  it('o banco cobra os MESMOS oito campos que a tela, e libera perdido e volta', () => {
    const corpo = sql.slice(sql.indexOf('create or replace function public.lead_coleta_faltando'),
      sql.indexOf('create or replace function public.lead_exige_coleta'));
    const noBanco = [...corpo.matchAll(/_faltando \|\| '([^']+)'::text/g)].map((m) => m[1]);
    expect(noBanco).toEqual(OITO_DE_23_09);
    expect(sql).toContain("if old.etapa_funil is distinct from 'novo' or new.etapa_funil in ('novo', 'perdido') then");
  });

  it('os campos do negócio chegam por parâmetro, não da linha antiga', () => {
    // No BEFORE UPDATE a tabela ainda tem o valor ANTIGO: quem preenche a data
    // e muda a etapa no mesmo salvar seria barrado pelo que acabou de digitar.
    expect(sql).toContain('new.id, new.tipo_evento_id, new.data_desejada, new.pax_estimado, new.local_evento');
  });
});

describe('migração 20260923140000: o reforço da trava', () => {
  it('cobra também no INSERT, menos quando o negócio nasce fechado', () => {
    // Nascer fechado é o caminho de Operações: venda que já aconteceu.
    expect(reforco).toContain("_cobra := new.etapa_funil not in ('novo', 'perdido', 'fechado');");
    expect(reforco).toMatch(/before insert or update of etapa_funil on public\.fato_lead/);
  });

  it('passar por perdido não zera a exigência', () => {
    expect(reforco).toContain("_cobra := old.etapa_funil in ('novo', 'perdido')");
    expect(reforco).toContain("and new.etapa_funil not in ('novo', 'perdido');");
  });

  it('a ficha recebe a empresa do próprio negócio', () => {
    expect(reforco).toContain('new.empresa_id := _empresa;');
    expect(reforco).toMatch(/before insert or update on public\.lead_ficha/);
  });

  it('as funções de apoio não ficam chamáveis por quem está logado', () => {
    expect(reforco).toContain('from public, anon, authenticated;');
    expect(reforco).toContain('revoke execute on function public.lead_coleta_faltando(uuid, uuid, date, integer, text)');
  });
});

describe('CampoHora: a máscara', () => {
  it('monta a hora enquanto se digita, só com número', () => {
    expect(mascaraHora('1')).toBe('1');
    expect(mascaraHora('19')).toBe('19');
    expect(mascaraHora('193')).toBe('19:3');
    expect(mascaraHora('1930')).toBe('19:30');
    expect(mascaraHora('19:30')).toBe('19:30');
  });

  it('apagar anda para trás até o campo ficar vazio', () => {
    // Com os dois pontos entrando já no segundo dígito, o backspace tirava o
    // ':' e a máscara devolvia: o campo travava em "19:" e não esvaziava.
    expect(mascaraHora('19:3')).toBe('19:3');
    expect(mascaraHora('19:')).toBe('19');
    expect(mascaraHora('1')).toBe('1');
    expect(mascaraHora('')).toBe('');
  });

  it('hora que não existe é aparada na hora de digitar', () => {
    expect(mascaraHora('25')).toBe('23');
    expect(mascaraHora('2599')).toBe('23:59');
  });

  it('colar três dígitos que começam em 3 ou mais vale como H:MM', () => {
    expect(mascaraHora('930')).toBe('09:30');
    expect(mascaraHora('845')).toBe('08:45');
    // Começando em 1 ou 2 continua sendo HH:M (pode virar 19:30)
    expect(mascaraHora('193')).toBe('19:3');
  });

  it('não passa de quatro dígitos e apaga até o vazio', () => {
    expect(mascaraHora('193045')).toBe('19:30');
    expect(mascaraHora('')).toBe('');
    expect(mascaraHora('abc')).toBe('');
  });

  it('só a hora fechada conta como valor', () => {
    expect(horaCompleta('19:30')).toBe(true);
    expect(horaCompleta('00:00')).toBe(true);
    expect(horaCompleta('19:')).toBe(false);
    expect(horaCompleta('')).toBe(false);
    expect(horaCompleta('24:00')).toBe(false);
  });

  it('a hora do banco (HH:MM:SS) aparece curta na tela', () => {
    expect(horaCurta('19:30:00')).toBe('19:30');
    expect(horaCurta('19:30')).toBe('19:30');
    expect(horaCurta(null)).toBe('');
  });
});
