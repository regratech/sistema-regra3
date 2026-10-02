// A Semana da agenda comercial e a aba Agenda do negócio.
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
import SemanaDaAgenda from '@/components/crm/SemanaDaAgenda';
import AgendaDoNegocio from '@/components/crm/AgendaDoNegocio';
import { instanteDeBrasilia, type Compromisso, type EventoDaOperacao } from '@/lib/agenda';
import type { Degustacao } from '@/lib/agenda';

// O cliente do banco não entra no teste (o de verdade tenta a rede já no import).
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
  apply: () => cadeia(),
});
const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: () => clienteFalso };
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

const semana = (props: Partial<Parameters<typeof SemanaDaAgenda>[0]> = {}) => {
  const onAbrir = vi.fn();
  const onAbrirDegustacao = vi.fn();
  const onNovo = vi.fn();
  const onMudarSemana = vi.fn();
  render(
    <SemanaDaAgenda
      compromissos={[]}
      degustacoes={[]}
      eventos={[]}
      segunda={SEGUNDA}
      onMudarSemana={onMudarSemana}
      onAbrir={onAbrir}
      onAbrirDegustacao={onAbrirDegustacao}
      onNovo={onNovo}
      nomeDoUsuario={nomeDoUsuario}
      meuUsuarioId="u-carla"
      {...props}
    />,
  );
  return { onAbrir, onAbrirDegustacao, onNovo, onMudarSemana };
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

describe('SemanaDaAgenda: o dia de cada compromisso', () => {
  it('23h30 de terça em Brasília fica na terça, mesmo já sendo quarta em UTC', () => {
    // Como o banco devolve: em UTC. Já é quarta, 02h30.
    const tarde = comp({ id: 'c-tarde', tipo: 'degustacao_individual', meio: 'presencial_buffet', inicio: '2026-09-30T02:30:00+00:00' });
    expect(new Date(tarde.inicio).getUTCDate()).toBe(30);
    // O relógio da máquina (Tóquio) também diz que é dia 30: quem lesse pelo
    // fuso local erraria o dia.
    expect(new Date(tarde.inicio).getDate()).toBe(30);

    const manha = comp({ id: 'c-manha', inicio: '2026-09-30T13:00:00+00:00' });
    // Gravado com o fuso de Brasília no texto (instanteDeBrasilia), domingo à noite.
    const domingo = comp({ id: 'c-dom', inicio: instanteDeBrasilia('2026-10-04', '23:30') });

    semana({ compromissos: [manha, tarde, domingo] });

    expect(within(dia('ter 29/09')).getByText('23h30')).toBeInTheDocument();
    expect(within(dia('qua 30/09')).queryByText('23h30')).toBeNull();
    expect(within(dia('qua 30/09')).getByText('10h')).toBeInTheDocument();
    expect(within(dia('dom 04/10')).getByText('23h30')).toBeInTheDocument();
    // E nada escorrega para a segunda seguinte (fora da semana).
    expect(screen.getAllByText('23h30')).toHaveLength(2);
  });

  it('no dia, os compromissos seguem a hora, não a ordem da lista', () => {
    const dez = comp({ id: 'a', inicio: '2026-10-01T13:00:00Z' });
    const oito = comp({ id: 'b', inicio: '2026-10-01T11:00:00Z' });
    const quinze = comp({ id: 'c', inicio: instanteDeBrasilia('2026-10-01', '15:30') });
    semana({ compromissos: [quinze, dez, oito] });
    const horas = within(dia('qui 01/10')).getAllByText(/^\d+h(\d\d)?$/).map((n) => n.textContent);
    expect(horas).toEqual(['8h', '10h', '15h30']);
  });

  it('o bloco mostra tipo, com quem e o alfinete do presencial', () => {
    semana({
      compromissos: [comp({ id: 'deg', tipo: 'degustacao_individual', meio: 'presencial_buffet', inicio: '2026-10-01T13:00:00Z' })],
    });
    const bloco = within(dia('qui 01/10')).getByRole('button', { name: /Degustação individual/ });
    expect(within(bloco).getByText('Degustação')).toBeInTheDocument();
    expect(within(bloco).getByText('Juliana')).toBeInTheDocument();
    expect(bloco.querySelector('svg.lucide-map-pin')).not.toBeNull();
    expect(bloco.getAttribute('aria-label')).toContain('presencial');
  });

  it('o status muda o desenho: pedido tracejado, cancelado riscado, realizado esmaecido', () => {
    semana({
      compromissos: [
        comp({ id: 'ped', status: 'solicitado', inicio: '2026-10-01T12:00:00Z' }),
        comp({ id: 'can', status: 'cancelado', inicio: '2026-10-01T13:00:00Z' }),
        comp({ id: 'rea', status: 'realizado', inicio: '2026-10-01T14:00:00Z' }),
      ],
    });
    const qui = dia('qui 01/10');
    const bloco = (status: string) => qui.querySelector(`[data-status="${status}"]`) as HTMLElement;
    expect(bloco('solicitado').className).toContain('border-dashed');
    expect(bloco('cancelado').querySelector('.line-through')).not.toBeNull();
    expect(bloco('realizado').className).toContain('opacity-50');
  });

  it('selo Participante só para quem participa e não é o responsável', () => {
    semana({
      compromissos: [
        comp({ id: 'part', responsavel_usuario_id: 'u-bruno', participantes_usuario_ids: ['u-carla'], inicio: '2026-10-01T13:00:00Z' }),
        comp({ id: 'resp', responsavel_usuario_id: 'u-carla', participantes_usuario_ids: ['u-carla'], inicio: '2026-10-02T13:00:00Z' }),
      ],
    });
    expect(within(dia('qui 01/10')).getByText('Participante')).toBeInTheDocument();
    expect(within(dia('sex 02/10')).queryByText('Participante')).toBeNull();
  });
});

describe('SemanaDaAgenda: eventos da Operação', () => {
  it('o evento aparece em cinza no topo do dia dele, só para leitura', () => {
    semana({
      eventos: [evento({ id: 'ev-1', nome: 'Casamento Ana e Pedro', data: '2026-10-02', hora_inicio: '19:30:00' })],
      compromissos: [comp({ id: 'cedo', inicio: '2026-10-02T11:00:00Z' })],
    });
    const sexta = dia('sex 02/10');
    const ev = within(sexta).getByText('Evento: Casamento Ana e Pedro · 19h30');
    expect(ev.className).toContain('bg-muted');
    expect(ev.className).toContain('text-muted-foreground');
    expect(ev.closest('button')).toBeNull();
    // No topo: vem antes do compromisso das 8h, mesmo sendo às 19h30.
    const bloco = within(sexta).getByText('8h');
    expect(ev.compareDocumentPosition(bloco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // E em nenhum outro dia.
    expect(screen.getAllByText(/Casamento Ana e Pedro/)).toHaveLength(1);
  });

  it('evento sem horário mostra só o nome', () => {
    semana({ eventos: [evento({ id: 'ev-2', nome: 'Formatura', data: '2026-09-28' })] });
    expect(within(dia('seg 28/09')).getByText('Evento: Formatura')).toBeInTheDocument();
  });
});

describe('SemanaDaAgenda: cliques e navegação', () => {
  it('clicar no compromisso abre; clicar no vazio do dia marca às 10h', () => {
    const c = comp({ id: 'abre', inicio: '2026-10-01T13:00:00Z' });
    const { onAbrir, onNovo } = semana({ compromissos: [c] });
    fireEvent.click(within(dia('qui 01/10')).getByRole('button', { name: /Follow up/ }));
    expect(onAbrir).toHaveBeenCalledWith(c);
    expect(onNovo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Novo compromisso em qui 01/10' }));
    expect(onNovo).toHaveBeenCalledWith('2026-10-01', '10:00');
  });

  it('sem onNovo, o vazio do dia não vira botão', () => {
    semana({ onNovo: undefined });
    expect(screen.queryByRole('button', { name: /Novo compromisso em/ })).toBeNull();
  });

  it('setas mudam a semana e Hoje volta para a semana de hoje', () => {
    const { onMudarSemana } = semana();
    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(onMudarSemana).toHaveBeenLastCalledWith('2026-09-21');
    fireEvent.click(screen.getByRole('button', { name: 'Semana seguinte' }));
    expect(onMudarSemana).toHaveBeenLastCalledWith('2026-10-05');
    // Hoje é domingo 27/09: a semana dele começa na segunda 21/09.
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(onMudarSemana).toHaveBeenLastCalledWith('2026-09-21');
  });

  it('no celular mostra um dia por vez, com a faixa dos sete dias', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    const { onMudarSemana, onNovo } = semana({
      compromissos: [comp({ id: 'ter', inicio: '2026-09-30T02:30:00+00:00' })],
    });
    // Hoje (27/09) não está nesta semana: abre na segunda.
    expect(screen.getByRole('region', { name: 'seg 28/09' })).toBeInTheDocument();
    expect(screen.queryByText('23h30')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^ter 29\/09, 1 compromisso$/ }));
    expect(within(dia('ter 29/09')).getByText('23h30')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Novo compromisso' }));
    expect(onNovo).toHaveBeenCalledWith('2026-09-29', '10:00');

    // Voltar dois dias passa da segunda para o domingo da semana anterior.
    fireEvent.click(screen.getByRole('button', { name: 'Dia anterior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dia anterior' }));
    expect(onMudarSemana).toHaveBeenLastCalledWith('2026-09-21');
  });
});

// A coletiva é UM bloco no dia: os clientes dela entram nele e não aparecem
// soltos; o bloco abre a degustação, e não um cliente.
describe('SemanaDaAgenda: a degustação coletiva', () => {
  const INICIO = instanteDeBrasilia('2026-10-03', '14:00');
  const coletiva = degustacao({ id: 'deg-1', inicio: INICIO, inscritos: 3, confirmados: 2, pedidos: 1 });
  const clientes = ['Ana Clara', 'Beto Lima', 'Caio Reis'].map((nome, i) => comp({
    id: `cli-${i}`, tipo: 'degustacao_coletiva', meio: 'presencial_buffet', degustacao_id: 'deg-1',
    responsavel_usuario_id: 'u-bruno', inicio: INICIO, status: i === 2 ? 'solicitado' : 'confirmado',
    cliente: { nome },
  }));
  const blocosDaColetiva = (nome: string) => within(dia(nome)).queryAllByRole('button', { name: /Degustação coletiva/ });

  it('três clientes viram um bloco só, com "3 de 8" e o pedido a confirmar', () => {
    const { onAbrir, onAbrirDegustacao } = semana({ compromissos: clientes, degustacoes: [coletiva] });
    const sabado = dia('sáb 03/10');
    expect(blocosDaColetiva('sáb 03/10')).toHaveLength(1);
    const bloco = blocosDaColetiva('sáb 03/10')[0];
    expect(bloco).toHaveTextContent('14h');
    expect(bloco).toHaveTextContent('Coletiva');
    expect(bloco).toHaveTextContent('3 de 8');
    expect(within(bloco).getByText('1 a confirmar')).toBeInTheDocument();
    expect(within(bloco).queryByText('Lotada')).toBeNull();
    // A cor é a do tipo coletiva.
    expect(bloco.querySelector('.bg-primary\\/55')).not.toBeNull();
    // Nenhum cliente solto no dia.
    for (const c of clientes) expect(within(sabado).queryByText(c.cliente!.nome)).toBeNull();
    expect(sabado.querySelectorAll('[data-status]')).toHaveLength(0);

    fireEvent.click(bloco);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(coletiva);
    expect(onAbrir).not.toHaveBeenCalled();
  });

  it('a coletiva sem cliente aparece; a lotada ganha o selo', () => {
    semana({
      degustacoes: [
        degustacao({ id: 'vazia', inicio: instanteDeBrasilia('2026-10-01', '15:00') }),
        degustacao({ id: 'cheia', inicio: instanteDeBrasilia('2026-10-02', '15:00'), vagas: 4, inscritos: 4, confirmados: 4 }),
      ],
    });
    expect(blocosDaColetiva('qui 01/10')).toHaveLength(1);
    expect(blocosDaColetiva('qui 01/10')[0]).toHaveTextContent('0 de 8');
    expect(blocosDaColetiva('sex 02/10')[0]).toHaveTextContent('4 de 4');
    expect(within(blocosDaColetiva('sex 02/10')[0]).getByText('Lotada')).toBeInTheDocument();
  });

  it('a coletiva que já passou conta quem teve baixa uma vez só, e não diz "0 de 8"', () => {
    // A view já põe em inscritos quem veio ou faltou: somar os clientes com
    // baixa por cima contava cada um duas vezes ("4 de 8").
    const antes = instanteDeBrasilia('2026-09-26', '14:00');
    const passada = degustacao({ id: 'deg-velha', inicio: antes, inscritos: 2, confirmados: 0, pedidos: 0 });
    semana({
      segunda: '2026-09-21',
      degustacoes: [passada],
      compromissos: [
        comp({ id: 'v1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes, status: 'realizado' }),
        comp({ id: 'v2', tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes, status: 'nao_compareceu' }),
      ],
    });
    const bloco = blocosDaColetiva('sáb 26/09')[0];
    expect(bloco).toHaveTextContent('2 de 8');
    expect(bloco).not.toHaveTextContent('4 de 8');
    expect(bloco).toHaveAccessibleName(/2 de 8 vagas/);
    // Ninguém espera baixa: esmaece, como o realizado.
    expect(bloco.className).toContain('opacity-50');
  });

  it('a coletiva que já passou com cliente esperando baixa não esmaece', () => {
    const antes = instanteDeBrasilia('2026-09-26', '14:00');
    const passada = degustacao({ id: 'deg-velha', inicio: antes, inscritos: 2, confirmados: 1, pedidos: 0 });
    semana({
      segunda: '2026-09-21',
      degustacoes: [passada],
      compromissos: [
        comp({ id: 'v1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes, status: 'realizado' }),
        comp({ id: 'v2', tipo: 'degustacao_coletiva', degustacao_id: 'deg-velha', inicio: antes, status: 'confirmado' }),
      ],
    });
    const bloco = blocosDaColetiva('sáb 26/09')[0];
    expect(bloco).toHaveTextContent('2 de 8');
    expect(bloco.className).not.toContain('opacity-50');
  });

  it('a lotada conta quem já teve baixa, o mesmo número do "X de Y"', () => {
    // Quatro vagas: dois vieram, dois estão confirmados. O banco não deixa entrar mais ninguém.
    semana({
      degustacoes: [degustacao({
        id: 'cheia', inicio: instanteDeBrasilia('2026-10-02', '15:00'), vagas: 4, inscritos: 4, confirmados: 2,
      })],
    });
    const bloco = blocosDaColetiva('sex 02/10')[0];
    expect(bloco).toHaveTextContent('4 de 4');
    expect(within(bloco).getByText('Lotada')).toBeInTheDocument();
  });

  it('no celular a coletiva conta um na faixa dos dias e mostra tudo numa linha', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
    const { onAbrirDegustacao } = semana({ compromissos: clientes, degustacoes: [coletiva] });
    fireEvent.click(screen.getByRole('button', { name: /^sáb 03\/10, 1 compromisso$/ }));
    const bloco = blocosDaColetiva('sáb 03/10')[0];
    expect(bloco).toHaveTextContent('· 3 de 8');
    fireEvent.click(bloco);
    expect(onAbrirDegustacao).toHaveBeenCalledWith(coletiva);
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
