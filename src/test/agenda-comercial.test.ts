// Agenda comercial: as listas da tela batem com o banco, as regras de movimento
// do funil e as contas de data e hora sempre no fuso de Brasília.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  TIPOS_COMPROMISSO, MEIOS_COMPROMISSO, STATUS_COMPROMISSO, ORIGENS_COMPROMISSO, CLASSIFICACOES, SEQUENCIAS_FOLLOW_UP,
  agruparDoDia, aoIrParaVisita, baixaPedeProximoPasso, diaFalado, ehDaPessoa, ehPresencial, horaFalada, hojeEmBrasilia,
  instanteDeBrasilia, movimentoAoConfirmar, movimentoAoFaltar, nomeDoMes, partesDeBrasilia, primeiroDoMes, primeiroNome, rotuloProximoPasso,
  segundaDaSemana, semanasDoMes, somarDias, somarMeses, type Compromisso,
  degustacaoEhDaPessoa, degustacaoJaAconteceu, degustacaoLotada, itensDaAgenda, pendentesDaDegustacao, vagasCurtas, vagasFaladas,
  type Degustacao, type ItemDaAgenda,
} from '@/lib/agenda';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf8').replace(/\r\n/g, '\n');
const sql = ler('supabase/migrations/20260927140000_agenda_comercial.sql');

/** Os valores de um check `coluna in (...)` da migração. */
function doCheck(coluna: string): string[] {
  const m = sql.match(new RegExp(`${coluna}\\s+text[^\\n]*check \\(${coluna} in \\(([^)]*)\\)`, 's'));
  if (!m) throw new Error(`check de ${coluna} não encontrado`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

const base = (x: Partial<Compromisso>): Compromisso => ({
  id: 'c', empresa_id: 'e', inicio: '2026-10-01T13:00:00.000Z', fim: '2026-10-01T13:15:00.000Z',
  tipo: 'follow_up', meio: 'whatsapp', motivo: null, local: null, lead_id: 'l', cliente_id: null, fornecedor_id: null,
  responsavel_usuario_id: 'u1', participantes_usuario_ids: [], pessoas_cliente: null, quem_decide: null, decisor_vem: null,
  restricoes: [], cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: null, degustacao_id: null,
  origem: 'equipe', status: 'confirmado', confirmado_em: null, confirmado_por: null, resultado: null, classificacao: null,
  baixa_em: null, baixa_por: null, anterior_id: null, proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 0,
  cancelado_em: null, criado_por: null, criado_em: '2026-09-30T12:00:00.000Z', atualizado_em: '2026-09-30T12:00:00.000Z',
  ...x,
});

describe('as listas da tela são as mesmas do banco', () => {
  it.each([
    ['tipo', TIPOS_COMPROMISSO.map((x) => x.value)],
    ['meio', MEIOS_COMPROMISSO.map((x) => x.value)],
    ['origem', ORIGENS_COMPROMISSO.map((x) => x.value)],
    ['status', STATUS_COMPROMISSO.map((x) => x.value)],
    ['classificacao', CLASSIFICACOES.map((x) => x.value)],
    ['follow_up_seq', SEQUENCIAS_FOLLOW_UP.map((x) => x.value)],
  ])('%s', (coluna, naTela) => {
    expect([...naTela].sort()).toEqual([...doCheck(coluna)].sort());
  });

  it('os rótulos seguem as regras de escrita', () => {
    const rotulos = [
      ...TIPOS_COMPROMISSO.map((x) => x.label), ...MEIOS_COMPROMISSO.map((x) => x.label),
      ...STATUS_COMPROMISSO.map((x) => x.label), ...CLASSIFICACOES.map((x) => x.label),
    ];
    for (const r of rotulos) {
      expect(r, r).not.toContain('—');
      // Maiúscula só na primeira palavra (WhatsApp e siglas à parte).
      const resto = r.split(' ').slice(1).filter((p) => !['WhatsApp', 'IA'].includes(p));
      for (const p of resto) expect(p[0], `${r}: ${p}`).toBe(p[0].toLowerCase());
    }
  });
});

describe('o funil anda com a agenda', () => {
  it('confirmar degustação ou visita ao espaço só move de Qualificado', () => {
    expect(movimentoAoConfirmar('degustacao_individual', 'qualificado')).toBe('visita');
    expect(movimentoAoConfirmar('degustacao_coletiva', 'qualificado')).toBe('visita');
    expect(movimentoAoConfirmar('visita_espaco', 'qualificado')).toBe('visita');
    expect(movimentoAoConfirmar('degustacao_individual', 'negociacao')).toBeNull();
    expect(movimentoAoConfirmar('reuniao', 'qualificado')).toBeNull();
  });

  it('faltar só volta de Degustação ou visita', () => {
    expect(movimentoAoFaltar('degustacao_individual', 'visita')).toBe('qualificado');
    expect(movimentoAoFaltar('degustacao_individual', 'negociacao')).toBeNull();
    expect(movimentoAoFaltar('follow_up', 'visita')).toBeNull();
  });

  it('a baixa pede próximo passo só de negócio aberto sem outro futuro', () => {
    expect(baixaPedeProximoPasso({ lead_id: 'l' }, 'proposta', false)).toBe(true);
    expect(baixaPedeProximoPasso({ lead_id: 'l' }, 'fechado', false)).toBe(false);
    expect(baixaPedeProximoPasso({ lead_id: 'l' }, 'perdido', false)).toBe(false);
    expect(baixaPedeProximoPasso({ lead_id: 'l' }, 'proposta', true)).toBe(false);
    expect(baixaPedeProximoPasso({ lead_id: null }, null, false)).toBe(false);
  });

  it('as mesmas regras estão no banco', () => {
    expect(sql).toContain("new.tipo in ('degustacao_individual', 'degustacao_coletiva', 'visita_espaco')");
    expect(sql).toContain("where id = new.lead_id and etapa_funil = 'qualificado'");
    expect(sql).toContain("update public.fato_lead set etapa_funil = 'qualificado' where id = _c.lead_id and etapa_funil = 'visita'");
    expect(sql).toContain("coalesce(_etapa, '') not in ('fechado', 'perdido')");
  });

  it('presencial é no buffet ou fora', () => {
    expect(ehPresencial('presencial_buffet')).toBe(true);
    expect(ehPresencial('presencial_fora')).toBe(true);
    expect(ehPresencial('ligacao')).toBe(false);
    expect(sql).toContain("new.meio not in ('presencial_buffet', 'presencial_fora')");
  });
});

describe('data e hora em Brasília', () => {
  it('monta o instante com -03:00 e lê de volta o mesmo dia e hora', () => {
    const iso = instanteDeBrasilia('2026-10-09', '14:00');
    expect(iso).toBe('2026-10-09T14:00:00-03:00');
    expect(new Date(iso).toISOString()).toBe('2026-10-09T17:00:00.000Z');
    expect(partesDeBrasilia(iso)).toMatchObject({ data: '2026-10-09', hora: '14:00', diaSemana: 5 });
  });

  it('23h30 de Brasília ainda é o mesmo dia, mesmo já sendo o dia seguinte em UTC', () => {
    expect(partesDeBrasilia('2026-10-10T02:30:00.000Z')).toMatchObject({ data: '2026-10-09', hora: '23:30' });
  });

  it('hoje, amanhã, ontem e o dia da semana', () => {
    expect(diaFalado('2026-10-09', '2026-10-09')).toBe('hoje');
    expect(diaFalado('2026-10-10', '2026-10-09')).toBe('amanhã');
    expect(diaFalado('2026-10-08', '2026-10-09')).toBe('ontem');
    expect(diaFalado('2026-10-13', '2026-10-09')).toBe('ter 13/10');
    expect(horaFalada('10:00')).toBe('10h');
    expect(horaFalada('10:30')).toBe('10h30');
  });

  it('somar dias e achar a segunda da semana não passam por fuso', () => {
    expect(somarDias('2026-10-31', 1)).toBe('2026-11-01');
    expect(segundaDaSemana('2026-10-04')).toBe('2026-09-28');
    expect(segundaDaSemana('2026-09-28')).toBe('2026-09-28');
    expect(hojeEmBrasilia(new Date('2026-10-10T02:30:00.000Z'))).toBe('2026-10-09');
  });

  it('o mês: primeiro dia, somar meses, nome e as semanas de segunda a domingo', () => {
    expect(primeiroDoMes('2026-09-27')).toBe('2026-09-01');
    expect(somarMeses('2026-09-27', 1)).toBe('2026-10-01');
    expect(somarMeses('2026-12-15', 1)).toBe('2027-01-01');
    expect(somarMeses('2026-01-31', -1)).toBe('2025-12-01');
    expect(nomeDoMes('2026-09-01')).toBe('Setembro 2026');
    expect(nomeDoMes('2026-03-01', true)).toBe('Mar');

    // Setembro de 2026 começa numa terça: a grade vai de 31/08 a 04/10.
    const setembro = semanasDoMes('2026-09-01');
    expect(setembro).toHaveLength(5);
    expect(setembro[0][0]).toBe('2026-08-31');
    expect(setembro[4][6]).toBe('2026-10-04');
    // Fevereiro de 2027 começa numa segunda e tem 28 dias: quatro semanas certinhas.
    expect(semanasDoMes('2027-02-10')).toHaveLength(4);
    // Agosto de 2026 começa num sábado e tem 31 dias: seis semanas.
    expect(semanasDoMes('2026-08-01')).toHaveLength(6);
  });

  it('ir para Degustação ou visita: com uma confirmada só move; com pedido, confirma; sem nada, marca', () => {
    const agora = new Date('2026-09-28T12:00:00Z');
    const c = (id: string, tipo: Compromisso['tipo'], status: Compromisso['status'], inicio = '2026-10-05T17:00:00Z') =>
      ({ id, tipo, status, inicio, fim: new Date(new Date(inicio).getTime() + 2 * 3600_000).toISOString() } as Compromisso);
    const ir = (lista: Compromisso[]) => aoIrParaVisita(lista, agora);
    expect(ir([])).toBe('marcar');
    // A confirmada de 10/09 que ficou sem baixa é a visita de antes, não a de agora.
    expect(ir([c('velha', 'degustacao_individual', 'confirmado', '2026-09-10T17:00:00Z')])).toBe('marcar');
    // A que está acontecendo agora (começou, ainda não acabou) ainda vale.
    expect(ir([c('agora', 'visita_espaco', 'confirmado', '2026-09-28T11:00:00Z')])).toBe('mover');
    // Follow up não conta, nem degustação que já teve baixa ou foi cancelada.
    expect(ir([
      c('f', 'follow_up', 'confirmado'), c('r', 'degustacao_individual', 'realizado'), c('x', 'visita_espaco', 'cancelado'),
    ])).toBe('marcar');
    expect(ir([c('v', 'visita_espaco', 'confirmado')])).toBe('mover');
    // Confirmada ganha do pedido: o pedido fica para a equipe decidir depois.
    expect(ir([c('p', 'degustacao_coletiva', 'solicitado'), c('v', 'visita_espaco', 'confirmado')])).toBe('mover');
    // Dois pedidos: abre o mais cedo.
    const passo = ir([
      c('tarde', 'degustacao_individual', 'solicitado', '2026-10-09T17:00:00Z'),
      c('cedo', 'visita_espaco', 'solicitado', '2026-10-06T17:00:00Z'),
    ]);
    expect(passo).toEqual({ pedido: expect.objectContaining({ id: 'cedo' }) });
  });

  it('o primeiro nome leva junto o aviso de sem acesso', () => {
    expect(primeiroNome('Carla Souza Lima')).toBe('Carla');
    expect(primeiroNome('Zé Antigo (sem acesso)')).toBe('Zé (sem acesso)');
    expect(primeiroNome('  ')).toBe('');
    expect(primeiroNome(null)).toBe('');
  });

  it('a linha do próximo passo no cartão', () => {
    const c = { tipo: 'follow_up' as const, follow_up_seq: '2' as const, inicio: instanteDeBrasilia('2026-10-02', '10:00') };
    expect(rotuloProximoPasso(c, 'Carla Souza', '2026-09-28')).toBe('Follow up 2 · sex 02/10 10h · Carla');
    expect(rotuloProximoPasso({ ...c, tipo: 'degustacao_individual', follow_up_seq: null }, null, '2026-10-02'))
      .toBe('Degustação · hoje 10h');
  });
});

describe('a tela Hoje', () => {
  const agora = new Date('2026-10-09T15:00:00.000Z'); // 12h em Brasília
  const lista = [
    base({ id: 'ontem', inicio: instanteDeBrasilia('2026-10-08', '16:00') }),
    base({ id: 'tarde', inicio: instanteDeBrasilia('2026-10-09', '17:00') }),
    base({ id: 'manha', inicio: instanteDeBrasilia('2026-10-09', '09:00') }),
    base({ id: 'amanha', inicio: instanteDeBrasilia('2026-10-10', '09:00') }),
    base({ id: 'pedido', status: 'solicitado' }),
    base({ id: 'feito', status: 'realizado', inicio: instanteDeBrasilia('2026-10-09', '08:00') }),
  ];

  it('separa atrasados, os de hoje pela hora e os pedidos', () => {
    const g = agruparDoDia(lista, agora);
    expect(g.atrasados.map((c) => c.id)).toEqual(['ontem']);
    expect(g.hoje.map((c) => c.id)).toEqual(['manha', 'tarde']);
    expect(g.pedidos.map((c) => c.id)).toEqual(['pedido']);
  });

  it('é da pessoa quem é responsável ou participa', () => {
    expect(ehDaPessoa(base({ responsavel_usuario_id: 'u1' }), 'u1')).toBe(true);
    expect(ehDaPessoa(base({ responsavel_usuario_id: 'u2', participantes_usuario_ids: ['u1'] }), 'u1')).toBe(true);
    expect(ehDaPessoa(base({ responsavel_usuario_id: 'u2' }), 'u1')).toBe(false);
    expect(ehDaPessoa(base({}), null)).toBe(false);
  });
});

describe('a degustação na agenda', () => {
  const deg = (x: Partial<Degustacao> & { id: string }): Degustacao => ({
    empresa_id: 'e', tipo: 'degustacao_coletiva', inicio: instanteDeBrasilia('2026-10-03', '14:00'),
    fim: instanteDeBrasilia('2026-10-03', '16:00'), meio: 'presencial_buffet', local: null, responsavel_usuario_id: 'u1',
    participantes_usuario_ids: [], vagas: 8, status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0,
    operacao_id: null, criado_por: null, criado_em: '2026-09-30T12:00:00.000Z', atualizado_em: '2026-09-30T12:00:00.000Z',
    inscritos: 0, confirmados: 0, pedidos: 0,
    ...x,
  });
  /** O cliente na coletiva: mesmo horário dela, como o banco garante. */
  const cliente = (id: string, d: Degustacao, x: Partial<Compromisso> = {}) =>
    base({ id, tipo: 'degustacao_coletiva', degustacao_id: d.id, inicio: d.inicio, fim: d.fim, ...x });
  /** O item em texto curto, para comparar a lista inteira de uma vez. */
  const curto = (i: ItemDaAgenda) =>
    (i.tipo === 'compromisso' ? i.compromisso.id : `${i.degustacao.id}[${i.clientes.map((c) => c.id).join(',')}]`);

  it('as vagas faladas e a lotada contam quem ocupa vaga, com baixa ou sem', () => {
    // inscritos já traz a confirmar, confirmados e quem veio ou faltou.
    expect(vagasCurtas({ inscritos: 3, vagas: 8 })).toBe('3 de 8');
    expect(vagasFaladas({ inscritos: 3, vagas: 8 })).toBe('3 de 8 vagas');
    expect(vagasFaladas({ inscritos: 0, vagas: 1 })).toBe('0 de 1 vaga');
    // Quem ainda espera baixa é outra conta: os confirmados e os pedidos.
    expect(pendentesDaDegustacao({ confirmados: 2, pedidos: 1 })).toBe(3);
    expect(pendentesDaDegustacao({ confirmados: 0, pedidos: 0 })).toBe(0);
    expect(degustacaoLotada({ inscritos: 7, vagas: 8 })).toBe(false);
    expect(degustacaoLotada({ inscritos: 8, vagas: 8 })).toBe(true);
    // Diminuir as vagas depois não esconde a lotação.
    expect(degustacaoLotada({ inscritos: 9, vagas: 8 })).toBe(true);
  });

  it('já aconteceu: passou do fim ou algum cliente já teve baixa', () => {
    const agora = new Date('2026-10-03T18:00:00Z');
    const fim = '2026-10-03T19:00:00Z';
    expect(degustacaoJaAconteceu({ fim, inscritos: 3, confirmados: 2, pedidos: 1 }, agora)).toBe(false);
    // Dois pendentes de três inscritos: o terceiro já veio ou faltou.
    expect(degustacaoJaAconteceu({ fim, inscritos: 3, confirmados: 2, pedidos: 0 }, agora)).toBe(true);
    // No fim em ponto já conta como passada, com ou sem pendente.
    expect(degustacaoJaAconteceu({ fim, inscritos: 1, confirmados: 1, pedidos: 0 }, new Date(fim))).toBe(true);
    expect(degustacaoJaAconteceu({ fim, inscritos: 0, confirmados: 0, pedidos: 0 }, new Date('2026-10-04T12:00:00Z'))).toBe(true);
  });

  it('a degustação é da pessoa responsável ou de quem participa', () => {
    expect(degustacaoEhDaPessoa(deg({ id: 'd' }), 'u1')).toBe(true);
    expect(degustacaoEhDaPessoa(deg({ id: 'd', responsavel_usuario_id: 'u2', participantes_usuario_ids: ['u1'] }), 'u1')).toBe(true);
    expect(degustacaoEhDaPessoa(deg({ id: 'd', responsavel_usuario_id: 'u2' }), 'u1')).toBe(false);
    expect(degustacaoEhDaPessoa(deg({ id: 'd', responsavel_usuario_id: null }), null)).toBe(false);
  });

  it('os clientes da coletiva viram um item só, e a coletiva sem cliente também aparece', () => {
    const cheia = deg({ id: 'cheia', inscritos: 3 });
    const vazia = deg({ id: 'vazia', inicio: instanteDeBrasilia('2026-10-04', '10:00'), fim: instanteDeBrasilia('2026-10-04', '12:00') });
    const antes = base({ id: 'antes', inicio: instanteDeBrasilia('2026-10-03', '09:00') });
    const lista = [cliente('c1', cheia), antes, cliente('c2', cheia), cliente('c3', cheia)];

    const itens = itensDaAgenda(lista, [vazia, cheia]);
    // Pelo início: o follow up das 9h, a coletiva das 14h com os três, a vazia do dia seguinte.
    expect(itens.map(curto)).toEqual(['antes', 'cheia[c1,c2,c3]', 'vazia[]']);
    const daColetiva = itens[1];
    expect(daColetiva.tipo === 'degustacao' && daColetiva.degustacao).toBe(cheia);
    expect(daColetiva.inicio).toBe(cheia.inicio);
  });

  it('a cancelada sem cliente some; com cliente ainda na lista, fica', () => {
    const cancelada = deg({ id: 'cancelada', status: 'cancelada' });
    expect(itensDaAgenda([], [cancelada])).toEqual([]);
    expect(itensDaAgenda([cliente('c1', cancelada)], [cancelada]).map(curto)).toEqual(['cancelada[c1]']);
  });

  it('cliente cuja coletiva não veio fica solto, para não sumir; a individual segue como compromisso', () => {
    const fora = deg({ id: 'fora' });
    const individual = deg({ id: 'ind', tipo: 'degustacao_individual', vagas: 1, inscritos: 1 });
    const daIndividual = base({
      id: 'i1', tipo: 'degustacao_individual', degustacao_id: 'ind', inicio: individual.inicio, fim: individual.fim,
    });
    // A individual na lista de degustações não vira item: quem aparece é o compromisso do cliente.
    expect(itensDaAgenda([cliente('solto', fora), daIndividual], [individual]).map(curto)).toEqual(['solto', 'i1']);
  });

  it('a ordem é pelo instante, e não pelo texto (o banco pode devolver fusos diferentes)', () => {
    // 16h30 em UTC é 13h30 em Brasília: vem antes da coletiva das 14h
    // (gravada com -03:00), mesmo com o texto "maior".
    const coletiva = deg({ id: 'col' });
    const utc = base({ id: 'utc', inicio: '2026-10-03T16:30:00.000Z' });
    expect(itensDaAgenda([utc], [coletiva]).map(curto)).toEqual(['utc', 'col[]']);
  });
});

describe('a migração da agenda', () => {
  it('segue o padrão do projeto', () => {
    const trava = sql.indexOf("set local lock_timeout = '5s';");
    expect(trava).toBeGreaterThan(-1);
    expect(trava).toBeLessThan(sql.search(/^(alter|create|drop|revoke|insert) /m));
    expect((sql.split('$fn$').length - 1) % 2).toBe(0);
    expect(sql).not.toContain('—');
  });

  it('as duas tabelas têm as quatro políticas do CRM', () => {
    for (const t of ['crm_compromisso', 'crm_compromisso_remarcacao']) {
      for (const p of ['crm_leitura', 'crm_escrita', 'crm_admin_leitura', 'crm_admin_escrita']) {
        expect(sql, `${t} ${p}`).toContain(`create policy ${p} on public.${t}`);
      }
      expect(sql, t).toContain(`alter table public.${t} enable row level security;`);
    }
  });

  it('o compromisso fala com o celular: identificador fixo, sequência e cancelado_em', () => {
    expect(sql).toMatch(/id\s+uuid primary key default gen_random_uuid\(\)/);
    expect(sql).toContain('new.sequencia := old.sequencia + 1;');
    expect(sql).toContain('new.cancelado_em := now();');
  });

  it('pedido da IA nasce solicitado e o conflito trava pelo responsável', () => {
    expect(sql).toContain("if new.origem = 'ia' then\n      new.status := 'solicitado';");
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).toContain("using errcode = 'exclusion_violation'");
  });

  it('as funções de gatilho não viram RPC e as RPCs não ficam para anon', () => {
    for (const f of ['crm_compromisso_prepara', 'crm_compromisso_conflito', 'crm_compromisso_registra_remarcacao', 'crm_compromisso_move_negocio', 'crm_interacao_vira_compromisso']) {
      expect(sql, f).toContain(`revoke execute on function public.${f}() from public, anon, authenticated;`);
    }
    expect(sql).toContain('revoke execute on function public.crm_dar_baixa(uuid, text, text, text, jsonb) from public, anon;');
    expect(sql).toContain('revoke execute on function public.crm_eventos_operacao(date, date, uuid) from public, anon;');
    expect(sql).toContain('revoke execute on function public.crm_responsavel_com_login(uuid, uuid) from public, anon, authenticated;');
  });

  it('a próxima ação do histórico vira compromisso sem derrubar a interação', () => {
    expect(sql).toContain('after insert on public.crm_interacao');
    expect(sql).toContain('on conflict (interacao_id) where interacao_id is not null do nothing');
    // Se o compromisso não puder nascer, a interação grava assim mesmo.
    expect(sql).toMatch(/exception when others then\s+raise warning/);
  });
});
