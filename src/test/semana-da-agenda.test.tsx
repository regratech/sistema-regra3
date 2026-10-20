// A grade da agenda comercial (no jeito do Teams, 14/10/2026) e a aba Agenda do negócio.
//
// O que se prova aqui, sem banco:
//   1. a Semana põe cada compromisso no dia de BRASÍLIA, mesmo quando o
//      instante em UTC já é o dia seguinte (23h30 de terça é 02h30 de quarta
//      em UTC). O teste roda com o relógio da máquina em Tóquio: se alguma
//      conta passasse pelo fuso do navegador, o compromisso mudaria de dia;
//   2. o evento da Operação aparece em cinza, no dia dele, e só para leitura;
//   3. a aba do negócio diz "Nada na agenda" quando nada está pendente e o
//      negócio está aberto, e mostra a linha do próximo quando há.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import SemanaDaAgenda, { HORA_PX } from '@/components/crm/SemanaDaAgenda';
import { posicionarDoDia } from '@/lib/agenda-calendario';
import AgendaDoNegocio from '@/components/crm/AgendaDoNegocio';
import { instanteDeBrasilia, type Compromisso, type EventoDaOperacao } from '@/lib/agenda';
import type { Degustacao } from '@/lib/agenda';

// O cliente do banco não entra no teste (o de verdade tenta a rede já no import).
// Içado (vi.hoisted): a tela importa a disponibilidade da agenda, que importa
// o cliente já no carregamento, antes do corpo deste arquivo rodar.
const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
    apply: () => cadeia(),
  });
  const c: Record<string, unknown> = { from: () => cadeia(), rpc: () => cadeia() };
  c.schema = () => c;
  return { clienteFalso: c };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso, urlDaTelaDeSenha: () => '',
}));
vi.mock('@/lib/crm-store', () => ({}));

// As listas são CONSTANTES por teste (o React Query devolve sempre a mesma
// referência; array novo a cada render faria os useMemo recalcularem à toa).
const dados = vi.hoisted(() => ({
  compromissos: [] as unknown[],
  leads: [] as unknown[],
  usuarios: [
    { id: 'u-carla', nome: 'Carla Souza', perfil: 'vendedor', tem_login: true },
    { id: 'u-bruno', nome: 'Bruno Lima', perfil: 'gestor', tem_login: true },
  ],
}));
// As degustações que a aba do negócio consulta pelo id, e quais ela pediu.
const vagasDoNegocio = vi.hoisted(() => ({
  lista: [] as { id: string; inscritos: number; vagas: number }[],
  lidas: [] as string[],
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => ({ empresaId: 'emp-1' }),
  useCompromissosDoLead: () => ({ data: dados.compromissos, isLoading: false, isError: false }),
  useLeads: () => ({ data: dados.leads }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.usuarios }),
  // A aba do negócio lê as vagas da coletiva do cliente (só o que ela usa).
  useDegustacao: (id: string | null | undefined) => {
    if (id) vagasDoNegocio.lidas.push(id);
    return { data: id ? vagasDoNegocio.lista.find((d) => d.id === id) : undefined };
  },
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({
  useEscopo: () => ({ empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true }),
}));

// O formulário e a baixa são de outras partes: aqui só importa QUAL abre e com o quê.
vi.mock('@/components/crm/CompromissoForm', async () => {
  const { createElement } = await import('react');
  return {
    default: (p: { aberto: boolean; compromisso?: { id: string } | null; inicial?: unknown }) => (p.aberto
      ? createElement('div', { 'data-testid': 'compromisso-form' },
        p.compromisso ? `ver ${p.compromisso.id}` : `novo ${JSON.stringify(p.inicial)}`)
      : null),
  };
});
vi.mock('@/components/crm/BaixaRapida', async () => {
  const { createElement } = await import('react');
  return {
    default: (p: { compromisso: { id: string } | null }) => (p.compromisso
      ? createElement('div', { 'data-testid': 'baixa-rapida' }, `baixa ${p.compromisso.id}`)
      : null),
  };
});

const comp = (p: Partial<Compromisso> & { id: string; inicio: string }): Compromisso => ({
  empresa_id: 'emp-1', fim: p.inicio, tipo: 'follow_up', meio: 'whatsapp', motivo: null, local: null,
  lead_id: 'lead-1', cliente_id: 'cli-1', fornecedor_id: null, responsavel_usuario_id: 'u-carla',
  participantes_usuario_ids: [], pessoas_cliente: null, quem_decide: null, decisor_vem: null,
  restricoes: [], cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: null,
  degustacao_id: null, origem: 'equipe', status: 'confirmado', confirmado_em: null,
  confirmado_por: null, resultado: null, classificacao: null, baixa_em: null, baixa_por: null,
  anterior_id: null, proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 0,
  cancelado_em: null, criado_por: null, criado_em: '2026-09-20T12:00:00Z',
  atualizado_em: '2026-09-20T12:00:00Z', cliente: { nome: 'Juliana' }, fornecedor: null,
  lead: { titulo: '1 aninho da filha da Juliana', etapa_funil: 'qualificado' },
  ...p,
});

const evento = (p: Partial<EventoDaOperacao> & { id: string; nome: string; data: string }): EventoDaOperacao => ({
  empresa_id: 'emp-1', tipo_key: null, lead_id: null, hora_inicio: null, ...p,
});

const nomes: Record<string, string> = { 'u-carla': 'Carla Souza', 'u-bruno': 'Bruno Lima' };
const nomeDoUsuario = (id: string | null) => (id ? nomes[id] ?? '' : '');

// Semana de 28/09/2026 (segunda) a 04/10/2026 (domingo). "Hoje" é domingo 27/09.
const SEGUNDA = '2026-09-28';

let fusoOriginal: string | undefined;
beforeAll(() => {
  fusoOriginal = process.env.TZ;
  process.env.TZ = 'Asia/Tokyo';
});
afterAll(() => {
  if (fusoOriginal === undefined) delete process.env.TZ;
  else process.env.TZ = fusoOriginal;
});

beforeEach(() => {
  // Só o Date é de mentira: os timers de verdade seguem para o React.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-27T15:00:00Z'));
  dados.compromissos = [];
  dados.leads = [{ id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', etapa_funil: 'qualificado' }];
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
});

const DIAS_DA_SEMANA = Array.from({ length: 7 }, (_, i) => {
  const d = new Date(`${SEGUNDA}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return d.toISOString().slice(0, 10);
});

const semana = (props: Partial<Parameters<typeof SemanaDaAgenda>[0]> = {}) => {
  const onAbrir = vi.fn();
  const onAbrirDegustacao = vi.fn();
  const onNovo = vi.fn();
  render(
    <SemanaDaAgenda
      compromissos={[]}
      degustacoes={[]}
      eventos={[]}
      dias={DIAS_DA_SEMANA}
      onAbrir={onAbrir}
      onAbrirDegustacao={onAbrirDegustacao}
      onNovo={onNovo}
      nomeDoUsuario={nomeDoUsuario}
      meuUsuarioId="u-carla"
      {...props}
    />,
  );
  return { onAbrir, onAbrirDegustacao, onNovo };
};

/** A degustação como a view crm_degustacao_com_vagas devolve. */
const degustacao = (p: Partial<Degustacao> & { id: string; inicio: string }): Degustacao => ({
  empresa_id: 'emp-1', tipo: 'degustacao_coletiva', fim: new Date(new Date(p.inicio).getTime() + 2 * 3600_000).toISOString(),
  meio: 'presencial_buffet', local: null, responsavel_usuario_id: 'u-bruno', participantes_usuario_ids: [], vagas: 8,
  status: 'ativa', cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: null, criado_por: null,
  criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z', inscritos: 0, confirmados: 0, pedidos: 0,
  ...p,
});

const dia = (nome: string) => screen.getByRole('region', { name: nome });
/** O quadro em que o bloco foi posto na grade (top, altura, raia). */
const caixaDo = (el: HTMLElement) => el.closest('div.absolute') as HTMLElement;

describe('Grade da agenda: o dia e a hora de cada compromisso', () => {
  it('23h30 de terça em Brasília fica na terça, mesmo já sendo quarta em UTC', () => {
    semana({
      compromissos: [comp({
        id: 'tarde', inicio: instanteDeBrasilia('2026-09-29', '23:30'), fim: instanteDeBrasilia('2026-09-30', '00:30'),
      })],
    });
    expect(within(dia('ter 29/09')).getByRole('button', { name: /Juliana/ })).toBeInTheDocument();
    expect(within(dia('qua 30/09')).queryByRole('button', { name: /Juliana/ })).not.toBeInTheDocument();
  });

  it('o bloco começa na hora dele e tem a altura da duração', () => {
    semana({
      compromissos: [comp({
        id: 'deg', tipo: 'degustacao_individual', meio: 'presencial_buffet',
        inicio: instanteDeBrasilia('2026-09-30', '14:30'), fim: instanteDeBrasilia('2026-09-30', '16:30'),
      })],
    });
    const caixa = caixaDo(within(dia('qua 30/09')).getByRole('button', { name: /Juliana/ }));
    expect(caixa.style.top).toBe(`${14.5 * HORA_PX}px`);
    expect(caixa.style.height).toBe(`${2 * HORA_PX}px`);
  });

  it('compromisso curto ganha meia hora de altura, para o texto caber', () => {
    semana({
      compromissos: [comp({
        id: 'fu', inicio: instanteDeBrasilia('2026-09-30', '09:00'), fim: instanteDeBrasilia('2026-09-30', '09:15'),
      })],
    });
    expect(caixaDo(within(dia('qua 30/09')).getByRole('button', { name: /Juliana/ })).style.height).toBe(`${HORA_PX / 2}px`);
  });

  it('no mesmo horário, os dois dividem a largura lado a lado', () => {
    semana({
      compromissos: [
        comp({ id: 'a', inicio: instanteDeBrasilia('2026-09-30', '10:00'), fim: instanteDeBrasilia('2026-09-30', '11:00'), cliente: { nome: 'Ana' } }),
        comp({ id: 'b', inicio: instanteDeBrasilia('2026-09-30', '10:30'), fim: instanteDeBrasilia('2026-09-30', '11:30'), cliente: { nome: 'Bia' } }),
        comp({ id: 'c', inicio: instanteDeBrasilia('2026-09-30', '13:00'), fim: instanteDeBrasilia('2026-09-30', '14:00'), cliente: { nome: 'Caio' } }),
      ],
    });
    const qua = within(dia('qua 30/09'));
    const ana = caixaDo(qua.getByRole('button', { name: /Ana/ }));
    const bia = caixaDo(qua.getByRole('button', { name: /Bia/ }));
    const caio = caixaDo(qua.getByRole('button', { name: /Caio/ }));
    expect([ana.style.left, ana.style.width]).toEqual(['0%', '50%']);
    expect([bia.style.left, bia.style.width]).toEqual(['50%', '50%']);
    // Às 13h não cruza com ninguém: a largura toda.
    expect([caio.style.left, caio.style.width]).toEqual(['0%', '100%']);
  });

  it('a raia livre é reaproveitada por quem começa depois que outro terminou', () => {
    const pos = posicionarDoDia([
      { tipo: 'compromisso', compromisso: comp({ id: 'a', inicio: instanteDeBrasilia('2026-09-30', '10:00'), fim: instanteDeBrasilia('2026-09-30', '12:00') }), inicio: instanteDeBrasilia('2026-09-30', '10:00') },
      { tipo: 'compromisso', compromisso: comp({ id: 'b', inicio: instanteDeBrasilia('2026-09-30', '10:00'), fim: instanteDeBrasilia('2026-09-30', '10:30') }), inicio: instanteDeBrasilia('2026-09-30', '10:00') },
      { tipo: 'compromisso', compromisso: comp({ id: 'c', inicio: instanteDeBrasilia('2026-09-30', '11:00'), fim: instanteDeBrasilia('2026-09-30', '11:30') }), inicio: instanteDeBrasilia('2026-09-30', '11:00') },
    ], '2026-09-30');
    const raia = Object.fromEntries(pos.map((p) => [p.item.tipo === 'compromisso' ? p.item.compromisso.id : '', [p.raia, p.raias]]));
    expect(raia).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2] });
  });

  it('o status muda o desenho: pedido tracejado, realizado esmaecido', () => {
    semana({
      compromissos: [
        comp({ id: 'p', status: 'solicitado', inicio: instanteDeBrasilia('2026-09-29', '10:00'), fim: instanteDeBrasilia('2026-09-29', '11:00') }),
        comp({ id: 'r', status: 'realizado', inicio: instanteDeBrasilia('2026-09-30', '10:00'), fim: instanteDeBrasilia('2026-09-30', '11:00') }),
      ],
    });
    expect(within(dia('ter 29/09')).getByRole('button', { name: /Juliana/ }).className).toContain('border-dashed');
    expect(within(dia('qua 30/09')).getByRole('button', { name: /Juliana/ }).className).toContain('opacity-50');
  });
});

describe('Grade da agenda: cabeçalho, eventos e a hora de agora', () => {
  it('cada coluna mostra o número e o nome do dia; Semana de trabalho tem cinco', () => {
    semana({ dias: DIAS_DA_SEMANA.slice(0, 5) });
    const grade = screen.getByTestId('grade-da-agenda');
    expect(within(grade).getByText('Segunda-feira')).toBeInTheDocument();
    expect(within(grade).getByText('Sexta-feira')).toBeInTheDocument();
    expect(within(grade).queryByText('Sábado')).not.toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(5);
  });

  it('o evento da Operação aparece na faixa Dia todo, só para leitura', () => {
    semana({ eventos: [evento({ id: 'ev', nome: 'Casamento Ana e Leo', data: '2026-10-03', hora_inicio: '19:00:00' })] });
    expect(screen.getByText('Dia todo')).toBeInTheDocument();
    expect(screen.getByText('Evento: Casamento Ana e Leo · 19h')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Casamento/ })).not.toBeInTheDocument();
  });

  it('sem evento da Operação, a faixa Dia todo não aparece', () => {
    semana();
    expect(screen.queryByText('Dia todo')).not.toBeInTheDocument();
  });

  it('a linha da hora de agora aparece com a bolinha só no dia de hoje', () => {
    // "Agora" é 27/09 às 12h em Brasília: a semana do dia 21 tem o domingo 27.
    const semanaDeHoje = Array.from({ length: 7 }, (_, i) => `2026-09-${String(21 + i).padStart(2, '0')}`);
    semana({ dias: semanaDeHoje });
    const linhaDeHoje = dia('dom 27/09').querySelector('[data-agora]') as HTMLElement;
    expect(linhaDeHoje).not.toBeNull();
    expect(linhaDeHoje.style.top).toBe(`${12 * HORA_PX}px`);
    expect(dia('sáb 26/09').querySelector('[data-agora]')).toBeNull();
  });

  it('fora da semana de hoje não há linha de agora', () => {
    semana();
    expect(screen.getByTestId('grade-da-agenda').querySelector('[data-agora]')).toBeNull();
  });
});

describe('Grade da agenda: cliques', () => {
  it('clicar no compromisso abre ele, e não marca outro em cima', () => {
    const c = comp({ id: 'x', inicio: instanteDeBrasilia('2026-09-30', '10:00'), fim: instanteDeBrasilia('2026-09-30', '11:00') });
    const { onAbrir, onNovo } = semana({ compromissos: [c] });
    fireEvent.click(within(dia('qua 30/09')).getByRole('button', { name: /Juliana/ }));
    expect(onAbrir).toHaveBeenCalledWith(c);
    expect(onNovo).not.toHaveBeenCalled();
  });

  it('clicar no vazio marca no dia, na meia hora clicada', () => {
    const { onNovo } = semana();
    const qui = dia('qui 01/10');
    // A coluna começa em 0 no teste: 14h40 cai na meia hora das 14h30.
    fireEvent.click(qui, { clientY: 14 * HORA_PX + (40 / 60) * HORA_PX });
    expect(onNovo).toHaveBeenCalledWith('2026-10-01', '14:30');
    fireEvent.click(qui, { clientY: 9 * HORA_PX + 1 });
    expect(onNovo).toHaveBeenLastCalledWith('2026-10-01', '09:00');
  });

  it('sem onNovo, o vazio não marca nada', () => {
    semana({ onNovo: undefined });
    fireEvent.click(dia('qui 01/10'), { clientY: 10 * HORA_PX });
    expect(dia('qui 01/10').className).not.toContain('cursor-pointer');
  });
});

describe('Grade da agenda: a degustação coletiva', () => {
  it('três clientes viram um bloco só, com "3 de 8", que abre a degustação', () => {
    const d = degustacao({ id: 'col', inicio: instanteDeBrasilia('2026-10-02', '14:00'), inscritos: 3, pedidos: 1 });
    const clientes = ['k1', 'k2', 'k3'].map((id) => comp({
      id, tipo: 'degustacao_coletiva', degustacao_id: 'col', meio: 'presencial_buffet',
      inicio: d.inicio, fim: d.fim, cliente: { nome: `Cliente ${id}` },
    }));
    const { onAbrirDegustacao } = semana({ compromissos: clientes, degustacoes: [d] });
    const sex = within(dia('sex 02/10'));
    const bloco = sex.getByRole('button', { name: /Degustação coletiva/ });
    expect(bloco).toHaveTextContent('3 de 8');
    expect(bloco).toHaveTextContent('1 a confirmar');
    expect(sex.queryByRole('button', { name: /Cliente k1/ })).not.toBeInTheDocument();
    // Duas horas de altura.
    expect(caixaDo(bloco).style.height).toBe(`${2 * HORA_PX}px`);
    fireEvent.click(bloco);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(d);
  });
});

describe('AgendaDoNegocio: a aba do negócio', () => {
  const abrir = (podeEditar = true) =>
    render(<AgendaDoNegocio leadId="lead-1" empresaId="emp-1" podeEditar={podeEditar} />);
  // A linha do próximo passo repete o tipo e a hora: o clique é na lista.
  const proximos = () => screen.getByRole('list', { name: 'Próximos compromissos' });

  it('negócio aberto sem nada pendente: "Nada na agenda", discreto', () => {
    dados.compromissos = [
      comp({ id: 'feito', status: 'realizado', resultado: 'Gostou do cardápio infantil', classificacao: 'quente', inicio: '2026-09-20T13:00:00Z' }),
    ];
    abrir();
    const aviso = screen.getByText('Nada na agenda');
    // Discreto (pedido de 28/09/2026): é informação, não alarme.
    expect(aviso.className).toContain('text-muted-foreground');
    expect(aviso.className).not.toContain('text-destructive');
    // O histórico mostra o resultado da baixa.
    expect(screen.getByText('Gostou do cardápio infantil')).toBeInTheDocument();
    expect(screen.getByText('Quente')).toBeInTheDocument();
  });

  it('sem compromisso nenhum, também avisa', () => {
    abrir();
    expect(screen.getByText('Nada na agenda')).toBeInTheDocument();
  });

  it('com pendente, mostra a linha do próximo (o mais cedo, não o primeiro da lista)', () => {
    // O banco devolve do mais novo para o mais antigo.
    dados.compromissos = [
      comp({ id: 'depois', tipo: 'degustacao_individual', meio: 'presencial_buffet', inicio: '2026-10-10T17:00:00Z' }),
      comp({ id: 'fu2', tipo: 'follow_up', follow_up_seq: '2', inicio: '2026-10-02T13:00:00Z' }),
      comp({ id: 'velho', status: 'realizado', inicio: '2026-09-20T13:00:00Z' }),
    ];
    abrir();
    expect(screen.getByText('Follow up 2 · sex 02/10 10h · Carla')).toBeInTheDocument();
    expect(screen.queryByText('Nada na agenda')).toBeNull();
  });

  it('negócio fechado sem pendente não pede próximo passo', () => {
    dados.leads = [{ id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', etapa_funil: 'fechado' }];
    abrir();
    expect(screen.queryByText('Nada na agenda')).toBeNull();
  });

  it('confirmado abre a baixa; pedido e histórico abrem o formulário', () => {
    dados.compromissos = [
      comp({ id: 'conf', status: 'confirmado', inicio: '2026-10-02T13:00:00Z' }),
      comp({ id: 'ped', status: 'solicitado', tipo: 'visita_espaco', inicio: '2026-10-03T13:00:00Z' }),
      comp({ id: 'hist', status: 'nao_compareceu', tipo: 'reuniao', inicio: '2026-09-20T13:00:00Z' }),
    ];
    abrir();
    fireEvent.click(within(proximos()).getByText(/^Follow up · /));
    expect(screen.getByTestId('baixa-rapida')).toHaveTextContent('baixa conf');

    fireEvent.click(within(proximos()).getByText(/^Visita ao espaço · /));
    expect(screen.getByTestId('compromisso-form')).toHaveTextContent('ver ped');

    fireEvent.click(within(screen.getByRole('list', { name: 'Histórico de compromissos' })).getByText(/^Reunião · /));
    expect(screen.getByTestId('compromisso-form')).toHaveTextContent('ver hist');
  });

  it('Novo compromisso já vem com o negócio e o cliente dele', () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: /Novo compromisso/ }));
    expect(screen.getByTestId('compromisso-form')).toHaveTextContent('"lead_id":"lead-1"');
    expect(screen.getByTestId('compromisso-form')).toHaveTextContent('"cliente_id":"cli-1"');
  });

  it('quem não pode editar só vê: sem botão de novo, e o confirmado abre para ver', () => {
    dados.compromissos = [comp({ id: 'conf', status: 'confirmado', inicio: '2026-10-02T13:00:00Z' })];
    abrir(false);
    expect(screen.queryByRole('button', { name: /Novo compromisso/ })).toBeNull();
    fireEvent.click(within(proximos()).getByText(/^Follow up · /));
    expect(screen.queryByTestId('baixa-rapida')).toBeNull();
    expect(screen.getByTestId('compromisso-form')).toHaveTextContent('ver conf');
  });

  describe('o cliente de uma degustação coletiva', () => {
    beforeEach(() => {
      vagasDoNegocio.lista = [{ id: 'deg-sab', inscritos: 3, vagas: 8 }];
      vagasDoNegocio.lidas = [];
    });
    afterEach(() => { vagasDoNegocio.lista = []; });

    const naColetiva = (p: Partial<Compromisso> & { id: string; inicio: string }) => comp({
      tipo: 'degustacao_coletiva', meio: 'presencial_buffet', degustacao_id: 'deg-sab', responsavel_usuario_id: 'u-bruno', ...p,
    });

    it('a linha diz "Coletiva · sáb 03/10 14h" e as vagas dela; confirmado abre a baixa', () => {
      // 17h UTC é 14h de Brasília (e 2h de domingo em Tóquio, o fuso da máquina no teste).
      dados.compromissos = [naColetiva({ id: 'col', inicio: '2026-10-03T17:00:00Z' })];
      abrir();
      const linha = within(proximos()).getByText('Coletiva · sáb 03/10 14h');
      expect(within(proximos()).getByText('Presencial no buffet · Bruno · 3 de 8 vagas')).toBeInTheDocument();
      expect(vagasDoNegocio.lidas).toContain('deg-sab');
      fireEvent.click(linha);
      expect(screen.getByTestId('baixa-rapida')).toHaveTextContent('baixa col');
    });

    it('no histórico não consulta as vagas', () => {
      dados.compromissos = [naColetiva({ id: 'col-velha', status: 'realizado', inicio: '2026-09-19T17:00:00Z' })];
      abrir();
      const historico = screen.getByRole('list', { name: 'Histórico de compromissos' });
      expect(within(historico).getByText('Coletiva · sáb 19/09 14h')).toBeInTheDocument();
      expect(within(historico).queryByText(/vagas/)).toBeNull();
      expect(vagasDoNegocio.lidas).toEqual([]);
    });

    it('sem a degustação carregada a linha aparece do mesmo jeito, só sem as vagas', () => {
      vagasDoNegocio.lista = [];
      dados.compromissos = [naColetiva({ id: 'col', inicio: '2026-10-03T17:00:00Z' })];
      abrir();
      expect(within(proximos()).getByText('Coletiva · sáb 03/10 14h')).toBeInTheDocument();
      expect(within(proximos()).getByText('Presencial no buffet · Bruno')).toBeInTheDocument();
    });
  });
});
