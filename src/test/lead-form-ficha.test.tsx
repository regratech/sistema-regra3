// O diálogo do negócio com a ficha do primeiro contato.
//
// O que este teste guarda (tudo decisão do dono em 23/09/2026):
//   1. a coleta mora em ABAS do mesmo diálogo, e o rodapé diz o que falta;
//   2. sem os oito campos o negócio NÃO sai de "Novo lead", e nada é gravado;
//   3. ir para "Perdido" nunca depende da ficha;
//   4. a ficha é gravada ANTES do negócio (a trava do banco lê o que está
//      gravado, então a ordem trocada barraria quem acabou de preencher).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LeadForm from '@/components/crm/LeadForm';
import type { Lead } from '@/lib/crm';

const toast = vi.hoisted(() => ({
  success: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  error: vi.fn((_texto: string, _op?: { description?: string }) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// O cliente do banco não entra no teste: o diálogo é testado pelas chamadas do
// store (trocadas abaixo), e o cliente de verdade tenta falar com a rede já no
// import. É o mesmo cliente de mentira dos outros testes de tela.
// vi.hoisted: a equipe do evento ordena pelo banco (useOrdemTabela), e isso
// traz o cliente já no import, antes de qualquer const deste arquivo existir.
const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_alvo, prop) => (prop === 'then'
      ? (ok: (v: unknown) => void) => ok({ data: null, error: null })
      : cadeia),
    apply: () => cadeia(),
  });
  const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: (): unknown => clienteFalso, auth: { getUser: async () => ({ data: { user: null } }) } };
  return { clienteFalso };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso,
  urlDaTelaDeSenha: () => '',
}));

type Payload = Record<string, unknown>;
const store = vi.hoisted(() => ({
  salvarLead: vi.fn(async (_p: Record<string, unknown>) => 'lead-1'),
  salvarFicha: vi.fn(async (_p: Record<string, unknown>) => undefined),
  salvarEquipeDoLead: vi.fn(async (_p: Record<string, unknown>) => undefined),
  salvarCliente: vi.fn(async (_p: Record<string, unknown>) => ({ id: 'cli-1' })),
  listarCompromissosDoLead: vi.fn(async (_id: string) => [] as unknown[]),
  // O WhatsApp do cliente novo não é de ninguém (o caso repetido está em
  // cliente-telefone-tela.test.tsx).
  clienteComTelefone: vi.fn(async (_empresa: string, _telefone: string | null, _ignorar?: string | null) => null),
}));
vi.mock('@/lib/crm-store', () => store);
// A aba Agenda tem o próprio teste (semana-da-agenda.test.tsx); aqui ela só
// precisa existir, sem puxar a cadeia do link do celular e o cliente do Supabase.
vi.mock('@/components/crm/AgendaDoNegocio', () => ({ default: () => null }));
// O Histórico também tem o dele (historico-do-negocio.test.tsx). Aqui ele só
// mostra o que o diálogo lhe passou.
vi.mock('@/components/crm/HistoricoDoNegocio', () => ({
  default: (p: {
    leadId: string; empresaId: string; valorDoNegocio: number | null; podeEditar: boolean;
    etapaAtual?: string | null; etapaDesde?: string | null;
  }) => (
    <div
      data-testid="historico"
      data-lead={p.leadId}
      data-empresa={p.empresaId}
      data-valor={String(p.valorDoNegocio)}
      data-pode-editar={String(p.podeEditar)}
      data-etapa={String(p.etapaAtual)}
      data-etapa-desde={String(p.etapaDesde)}
    />
  ),
}));

// As listas são CONSTANTES: devolver um array novo a cada render faria o
// `useMemo` do cliente escolhido recalcular sem parar, e o formulário entraria
// em laço (na tela de verdade o React Query devolve sempre a mesma referência).
const dados = vi.hoisted(() => ({
  atual: null as unknown,
  /** A consulta da ficha já voltou? (é o que segura o Salvar) */
  chegou: true,
  falhou: false,
  clientes: [{ id: 'cli-1', nome: 'Juliana', telefone: null, email: null, origem: null, empresa_id: 'emp-1' }],
  tipos: [{ id: 'tipo-1', nome: 'Aniversário infantil' }, { id: 'tipo-2', nome: 'Outro' }],
  usuarios: [{ id: 'user-1', nome: 'Ana', perfil: 'gestor' }],
  empresa: { empresaId: 'emp-1' },
  escopo: { empresaAlvo: 'emp-1', podeEditar: true },
  // Escala do evento: também é lista constante, pelo mesmo motivo acima.
  equipe: [] as unknown[],
  escala: [] as string[],
  escalaChegou: true,
  escalaFalhou: false,
}));
const ficha = dados as { atual: unknown; chegou: boolean; falhou: boolean };
dados.chegou = true;
dados.falhou = false;
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useClientes: () => ({ data: dados.clientes }),
  useTiposEvento: () => ({ data: dados.tipos }),
  useUsuarios: () => ({ data: dados.usuarios }),
  // O Responsável lê todas as pessoas do buffet (com login ou só em Minha equipe).
  usePessoasDoBuffet: () => ({ data: (dados.usuarios ?? []).map((u: object) => ({ tem_login: true, ...u })) }),
  useFicha: () => ({ data: dados.atual, isSuccess: dados.chegou, isError: dados.falhou }),
  useEquipe: () => ({ data: dados.equipe }),
  useEscaladosNoDia: () => ({ data: undefined }),
  // A escala chega com dias e diária (a equipe do evento, na aba Interno); os testes daqui só olham quem está nela.
  useEquipeDoLead: () => ({
    data: dados.escala?.map((pessoa_id: string) => ({ pessoa_id, dias: 1, diaria: null })),
    isSuccess: dados.escalaChegou,
    isError: dados.escalaFalhou ?? false,
  }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));

const lead: Lead = {
  id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', tipo_evento_id: null,
  etapa_funil: 'novo', titulo: '1 aninho da filha da Juliana', data_desejada: null,
  pax_estimado: null, valor_estimado: null, responsavel_usuario_id: null, local_evento: null,
  observacoes: null, motivo_perda: null, motivo_perda_outro: null, tipo_evento_outro: null,
  ordem: 0, etapa_alterada_em: '2026-09-20T12:00:00Z', criado_em: '2026-09-20T12:00:00Z',
  atualizado_em: '2026-09-20T12:00:00Z', cliente: null, tipo_evento: null,
};

/** A ficha completa como o banco devolve (o que a trava exige). */
const fichaCompleta = {
  lead_id: 'lead-1', empresa_id: 'emp-1',
  hora_inicio: '19:30:00', hora_fim: '23:30:00', cidade: 'Campinas',
  cep: null, logradouro: null, numero: null, complemento: null, bairro: null, uf: null,
  empresa_solicitante: null, briefing: null, publico: null, tema: 'Boho', verba: null,
  gastronomia: null, restricoes: [], restricoes_obs: null, tipo_servico: ['Empratado'],
  tipo_servico_obs: null, bebidas: [], bebidas_obs: null, outros_servicos: null,
  estrutura_local: null, restricoes_local: null, mobiliarios: null, alimentacao_staff: null,
  outros_fornecedores: null, lugares_sentados: null, qtd_mesas: null, pontos_buffet: null,
  pontos_buffet_tamanho: null, apoios_bebida: null, apoios_bebida_tamanho: null,
  mesa_posta: null, mesa_posta_config: null, estilo_decoracao: null, estilo_material: null,
  salao_obs: null, proposta_prazo: null, proposta_canal: null, proposta_horario: null,
  atendimento_telefone: null, coordenacao_usuario_id: null, coordenacao_telefone: null,
  cmv: null, custo_staff: null, custo_louca_frete: null, custo_outro: null, custo_outro_desc: null,
  criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z',
};

const completo: Lead = {
  ...lead, tipo_evento_id: 'tipo-1', data_desejada: '2026-12-05', pax_estimado: 120,
  local_evento: 'Chácara do tio',
};

beforeEach(() => {
  vi.clearAllMocks();
  ficha.atual = null;
  ficha.chegou = true;
  ficha.falhou = false;
});

const fechar = vi.fn();
const abrir = (l: Lead, extra: { etapaDestino?: Lead['etapa_funil'] } = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <LeadForm aberto lead={l} onFechar={fechar} {...extra} />
  </QueryClientProvider>,
);

/**
 * O dropdown do app é um botão `combobox` com o valor atual escrito dentro.
 * O nome acessível dele vem do rótulo do campo, então quem identifica o
 * dropdown certo é o texto da escolha atual.
 */
const trocarEtapa = async (de: string, para: string) => {
  const alvo = screen.getAllByRole('combobox').find((b) => (b.textContent ?? '').includes(de));
  if (!alvo) throw new Error(`Nenhum dropdown mostrando "${de}"`);
  fireEvent.click(alvo);
  fireEvent.click(await screen.findByRole('option', { name: para }));
};

/** Os rótulos dos campos marcados com a borda vermelha, na aba aberta. */
const marcados = () => Array.from(document.querySelectorAll('label[data-falta]'))
  .map((l) => l.querySelector('span')?.firstChild?.textContent?.trim());

describe('LeadForm: a ficha em abas', () => {
  it('mostra as abas do negócio, com a equipe dentro do Interno', () => {
    abrir(lead);
    for (const nome of ['Negócio', 'Briefing', 'Estrutura', 'Interno']) {
      expect(screen.getByRole('button', { name: nome }), nome).toBeInTheDocument();
    }
    // A aba Equipe juntou-se ao Interno (29/09/2026).
    expect(screen.queryByRole('button', { name: 'Equipe' })).toBeNull();
    // O primeiro teste do arquivo paga a montagem do diálogo inteiro: com a
    // suíte toda rodando ele passava dos 5 s padrão.
  }, 15000);

  it('o Histórico só existe no negócio salvo e recebe o valor que está na tela', () => {
    // O negócio que ainda não existe não tem história (nem agenda).
    const novo = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LeadForm aberto lead={null} onFechar={fechar} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Histórico' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agenda' })).toBeNull();
    novo.unmount();

    abrir({ ...completo, valor_estimado: 30000 });
    // O valor mudado e ainda não salvo é o que a proposta enviada vai trazer.
    fireEvent.change(screen.getByLabelText('Valor estimado (R$)'), { target: { value: '32000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }));
    const aba = screen.getByTestId('historico');
    expect(aba).toHaveAttribute('data-lead', 'lead-1');
    expect(aba).toHaveAttribute('data-empresa', 'emp-1');
    expect(aba).toHaveAttribute('data-valor', '32000');
    expect(aba).toHaveAttribute('data-pode-editar', 'true');
  });

  it('a etapa do topo do Histórico é a do negócio gravado, não a do select da tela', () => {
    // O diálogo abriu pelo arrasto para Cardápio e orçamento: o select já
    // mostra o destino, mas o negócio gravado ainda está em Novo lead.
    abrir(completo, { etapaDestino: 'proposta' });
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }));
    const aba = screen.getByTestId('historico');
    expect(aba).toHaveAttribute('data-etapa', 'novo');
    expect(aba).toHaveAttribute('data-etapa-desde', '2026-09-20T12:00:00Z');
  });

  it('o que falta para sair de Novo lead fica marcado no campo, e a aba ganha o ponto vermelho', () => {
    abrir(lead);
    // Sem a lista no rodapé: a marca é o próprio campo.
    expect(screen.queryByText(/Falta para sair de Novo lead/)).not.toBeInTheDocument();
    // Todos os oito na aba Negócio (pedido de 28/09/2026), na ordem da tela.
    expect(marcados()).toEqual([
      'Tipo de evento', 'Data desejada', 'Convidados (estimativa)', 'Início', 'Término',
      'Nome do espaço', 'Cidade', 'Tipo de serviço',
    ]);
    expect(screen.getByText('Tipo de evento').closest('label')).toHaveClass('[&_[role=combobox].glass-input]:!border-destructive');
    // O título, o valor e a duração não são cobrados.
    expect(screen.getByText('Título do negócio').closest('label')).not.toHaveAttribute('data-falta');
    expect(screen.getByText('Duração (horas)').closest('label')).not.toHaveAttribute('data-falta');
    // Só a aba Negócio avisa: as outras não têm nada obrigatório.
    expect(screen.getByRole('button', { name: 'Negócio' })).toHaveAttribute('data-alerta');
    for (const nome of ['Briefing', 'Estrutura', 'Interno']) {
      expect(screen.getByRole('button', { name: nome }), nome).not.toHaveAttribute('data-alerta');
    }
    // O tema ficou livre.
    fireEvent.click(screen.getByRole('button', { name: 'Briefing' }));
    expect(marcados()).toEqual([]);
    expect(screen.getByText('Tema ou referência')).toBeInTheDocument();
  });

  it('preencheu, a marca some na hora', () => {
    abrir(lead);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 150'), { target: { value: '120' } });
    expect(marcados()).not.toContain('Convidados (estimativa)');
  });

  it('com a ficha completa nada fica marcado', () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    expect(marcados()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Negócio' })).not.toHaveAttribute('data-alerta');
  });

  it('fora de Novo lead não marca nada, mesmo com a ficha vazia', () => {
    abrir({ ...lead, etapa_funil: 'proposta' });
    expect(marcados()).toEqual([]);
  });

  it('a aba Negócio traz o horário, o endereço, o serviço e o contato do cliente; a aba Evento saiu', () => {
    abrir(lead);
    for (const rotulo of ['Início', 'Duração (horas)', 'Término', 'CEP', 'Logradouro', 'Número', 'Bairro', 'Cidade', 'UF', 'Tipo de serviço']) {
      expect(screen.getByText(rotulo), rotulo).toBeInTheDocument();
    }
    // O contato do cliente, logo abaixo dele (29/09/2026): o Solicitante e a
    // Empresa, que repetia o nome do cliente, saíram com a aba Evento.
    expect(screen.getByLabelText('WhatsApp do cliente')).toBeInTheDocument();
    expect(screen.getByText('Como conheceu')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Evento' })).toBeNull();
    expect(screen.queryByText('Solicitante')).toBeNull();
    expect(screen.queryByText('Empresa')).toBeNull();
    // Cada campo num lugar só.
    fireEvent.click(screen.getByRole('button', { name: 'Briefing' }));
    expect(screen.queryByText('Tipo de serviço')).not.toBeInTheDocument();
  });
});

describe('LeadForm: a trava de Novo lead', () => {
  it('não grava nada ao tentar avançar sem a coleta, e avisa o que falta', async () => {
    abrir(lead);
    await trocarEtapa('Novo lead', 'Cardápio e orçamento');
    // Desde 16/10/2026 o Salvar fica parado com obrigatório faltando, e o
    // aviso de cima diz o que falta.
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    const aviso = screen.getByRole('alert');
    expect(aviso).toHaveTextContent('Para mover para Cardápio e orçamento, complete os campos marcados em vermelho.');
    expect(aviso).toHaveTextContent(
      'Falta preencher: tipo de evento, data desejada, convidados, local, cidade, horário de início, horário de término, tipo de serviço.',
    );
    fireEvent.click(botao);
    expect(store.salvarLead).not.toHaveBeenCalled();
    expect(store.salvarFicha).not.toHaveBeenCalled();
    // O diálogo não fecha: a pessoa continua de onde parou.
    expect(fechar).not.toHaveBeenCalled();
  });

  it('marcar como perdido nunca depende da ficha, só do motivo', { timeout: 30_000 }, async () => {
    abrir(lead);
    await trocarEtapa('Novo lead', 'Perdido');
    // O motivo é obrigatório: marcado e com o Salvar parado até a escolha.
    expect(marcados()).toContain('Motivo da perda *');
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    // O foco volta ao seletor de etapa depois que a lista fecha: abrir a
    // próxima antes disso a faria fechar sozinha.
    await waitFor(() => expect(document.activeElement).toHaveTextContent('Perdido'));
    await trocarEtapa('Escolha o motivo', 'Preço');
    expect(marcados()).not.toContain('Motivo da perda *');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ etapa_funil: 'perdido', motivo_perda: 'Preço' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('com tudo preenchido, avança e grava a FICHA antes do negócio', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    await trocarEtapa('Novo lead', 'Cardápio e orçamento');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    const ordemFicha = store.salvarFicha.mock.invocationCallOrder[0];
    const ordemLead = store.salvarLead.mock.invocationCallOrder[0];
    expect(ordemFicha).toBeLessThan(ordemLead);
    expect(store.salvarFicha.mock.calls[0][0]).toMatchObject({
      lead_id: 'lead-1', cidade: 'Campinas', hora_inicio: '19:30', hora_fim: '23:30', tema: 'Boho',
      tipo_servico: ['Empratado'],
    });
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ etapa_funil: 'proposta' });
  });

  it('não grava enquanto a ficha não chegou (senão apagaria os 40 campos)', async () => {
    ficha.atual = undefined;
    ficha.chegou = false;
    abrir(completo);
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    fireEvent.click(salvar);
    expect(store.salvarFicha).not.toHaveBeenCalled();
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('negócio NOVO nasce em Novo lead: não tem seletor para nascer lá na frente', () => {
    // Um passo por vez (28/09/2026): o novo entra em Novo lead e anda pelo
    // quadro, que cobra a ficha na saída.
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LeadForm aberto lead={null} onFechar={vi.fn()} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('Etapa do funil')).toBeNull();
  });

  it('o seletor de etapa só oferece a de agora, a seguinte e o Perdido', async () => {
    abrir(lead);
    const alvo = screen.getAllByRole('combobox').find((b) => (b.textContent ?? '').includes('Novo lead'))!;
    fireEvent.click(alvo);
    const opcoes = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(opcoes).toEqual(['Novo lead', 'Cardápio e orçamento', 'Perdido']);
  });

  it('hora pela metade segura o cartão em Novo lead', async () => {
    ficha.atual = { ...fichaCompleta, hora_inicio: null };
    abrir(completo);
    await trocarEtapa('Novo lead', 'Cardápio e orçamento');
    fireEvent.change(screen.getByPlaceholderText('Ex.: 19:30'), { target: { value: '19' } });
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Falta preencher: horário de início.');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('hora pela metade não vira valor no banco', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    const hora = screen.getByPlaceholderText('Ex.: 23:00');
    fireEvent.change(hora, { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarFicha).toHaveBeenCalled());
    expect((store.salvarFicha.mock.calls[0][0] as Payload).hora_fim).toBeNull();
  });
});

/**
 * A escala do evento (pedido de 23/09/2026: "pode ser colocado em qualquer
 * fase do funil"). O risco aqui é o mesmo que a ficha já teve: a lista chega
 * por uma consulta própria, e salvar antes dela chegar mandaria uma lista
 * vazia por cima de quem já estava escalado.
 */
describe('LeadForm: a escala do evento', () => {
  beforeEach(() => {
    dados.escala = [];
    dados.escalaChegou = true;
  });

  it('grava a escala que veio do banco', async () => {
    ficha.atual = fichaCompleta;
    dados.escala = ['p1', 'p2'];
    abrir(completo);

    // Sem mudança o Salvar fica parado: muda o título para ter o que salvar.
    fireEvent.change(screen.getByDisplayValue('1 aninho da filha da Juliana'), { target: { value: 'Aniversário da Juliana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarEquipeDoLead).toHaveBeenCalled());
    expect((store.salvarEquipeDoLead.mock.calls[0][0] as Payload).pessoas).toEqual([
      { pessoaId: 'p1', dias: 1, diaria: null },
      { pessoaId: 'p2', dias: 1, diaria: null },
    ]);
  });

  it('salvar antes de a escala chegar não apaga ninguém', async () => {
    ficha.atual = fichaCompleta;
    dados.escala = ['p1', 'p2'];
    dados.escalaChegou = false;
    abrir(completo);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarFicha).toHaveBeenCalled());
    expect(store.salvarEquipeDoLead).not.toHaveBeenCalled();
  });
});

describe('LeadForm: Degustação ou visita só com ela marcada', () => {
  const qualificado: Lead = { ...completo, etapa_funil: 'qualificado' };
  // Daqui a uma semana, pelo relógio de quem roda o teste: a confirmada que já
  // passou não conta, então a data não pode ser fixa.
  const daqui = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();
  const visita = (status: string) => ({
    id: 'c-1', lead_id: 'lead-1', tipo: 'degustacao_individual', status,
    inicio: daqui(7), fim: daqui(7.1),
  });

  it('sem nada marcado não grava e leva para a agenda do negócio', async () => {
    ficha.atual = fichaCompleta;
    store.listarCompromissosDoLead.mockResolvedValueOnce([]);
    abrir(qualificado);
    await trocarEtapa('Qualificado', 'Degustação ou visita');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe('Marque a degustação ou a visita antes');
    expect(toast.error.mock.calls[0][1]?.description).toContain('agenda do negócio');
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('com o pedido da IA esperando, pede para confirmar em vez de marcar outro', async () => {
    ficha.atual = fichaCompleta;
    store.listarCompromissosDoLead.mockResolvedValueOnce([visita('solicitado')]);
    abrir(qualificado);
    await trocarEtapa('Qualificado', 'Degustação ou visita');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][1]?.description).toContain('pedido esperando confirmação');
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('com a degustação confirmada, grava a etapa', async () => {
    ficha.atual = fichaCompleta;
    store.listarCompromissosDoLead.mockResolvedValueOnce([visita('confirmado')]);
    abrir(qualificado);
    await trocarEtapa('Qualificado', 'Degustação ou visita');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ etapa_funil: 'visita' });
  });

  it('negócio que já está em Degustação ou visita salva sem conferir a agenda', async () => {
    ficha.atual = fichaCompleta;
    abrir({ ...completo, etapa_funil: 'visita' });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.listarCompromissosDoLead).not.toHaveBeenCalled();
  });
});

describe('LeadForm: o endereço junto do nome do espaço', () => {
  it('a aba Negócio pede o nome do espaço e, logo abaixo, o endereço da ficha', () => {
    ficha.atual = { ...fichaCompleta, logradouro: 'Rua Conceição', numero: '250', bairro: 'Centro', uf: 'SP', cep: '13015-100' };
    abrir({ ...completo, local_evento: 'Chácara do tio, Rua Conceição, 250, Centro, Campinas/SP, 13015-100' });
    // O nome é o que sobra tirando o endereço da ficha do fim.
    expect(screen.getByDisplayValue('Chácara do tio')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Rua Conceição')).toBeInTheDocument();
    expect(screen.getByDisplayValue('250')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Centro')).toBeInTheDocument();
    expect(screen.queryByText('Pôr o endereço na aba Evento')).not.toBeInTheDocument();
  });

  it('salvar grava o local montado: nome do espaço mais o endereço', async () => {
    ficha.atual = { ...fichaCompleta, logradouro: 'Rua Conceição', numero: '250', uf: 'SP' };
    abrir({ ...completo, local_evento: 'Chácara do tio' });
    fireEvent.change(screen.getByDisplayValue('Chácara do tio'), { target: { value: 'Salão Jardim' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ local_evento: 'Salão Jardim, Rua Conceição, 250, Campinas/SP' });
  });

  it('negócio antigo com o endereço escrito à mão fica com o texto inteiro como nome', () => {
    ficha.atual = fichaCompleta;
    abrir({ ...completo, local_evento: 'Casa da Dona Marta, estrada velha km 3' });
    expect(screen.getByDisplayValue('Casa da Dona Marta, estrada velha km 3')).toBeInTheDocument();
  });
});

describe('LeadForm: arrastado para Qualificado com dados faltando', () => {
  it('abre já com a etapa de destino e o aviso de cima, com os campos marcados', () => {
    abrir(lead, { etapaDestino: 'qualificado' });
    expect(screen.getAllByRole('combobox').some((b) => (b.textContent ?? '').includes('Qualificado'))).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent('Para mover para Qualificado, complete os campos marcados em vermelho.');
    expect(document.querySelectorAll('label[data-falta]').length).toBe(8);
  });

  it('com falta o Salvar fica parado, o aviso diz o que falta e nada é gravado', async () => {
    ficha.atual = { ...fichaCompleta, hora_fim: null };
    abrir(completo, { etapaDestino: 'qualificado' });
    // Pedido de 16/10/2026: obrigatório faltando deixa o Salvar parado.
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.getByRole('alert')).toHaveTextContent('Falta preencher: horário de término.');
    expect(marcados()).toEqual(['Término']);
    fireEvent.click(botao);
    expect(store.salvarLead).not.toHaveBeenCalled();
    expect(store.salvarFicha).not.toHaveBeenCalled();
    expect(fechar).not.toHaveBeenCalled();
  });

  it('completo, salvar move o negócio para Qualificado e a janela fica aberta', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo, { etapaDestino: 'qualificado' });
    // A etapa de destino já é uma mudança: o Salvar abre aceso.
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ etapa_funil: 'qualificado' });
    // Salvou: nada mais a salvar, e a janela só fecha no X ou no clique fora.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled());
    // O do rodapé e o X do canto: os dois fecham.
    expect(screen.getAllByRole('button', { name: 'Fechar' })).toHaveLength(2);
    expect(fechar).not.toHaveBeenCalled();
  });
});

describe('LeadForm: o horário, um campo calculando o outro', () => {
  it('início mais a duração dá o término, também no dia seguinte', () => {
    ficha.atual = { ...fichaCompleta, hora_inicio: null, hora_fim: null };
    abrir(completo);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 19:30'), { target: { value: '20:00' } });
    fireEvent.change(screen.getByPlaceholderText('Ex.: 4'), { target: { value: '5' } });
    expect(screen.getByPlaceholderText('Ex.: 23:00')).toHaveValue('01:00');
    expect(screen.getByText('No dia seguinte')).toBeInTheDocument();
  });

  it('os botões de duração preenchem o término num toque', () => {
    ficha.atual = { ...fichaCompleta, hora_inicio: null, hora_fim: null };
    abrir(completo);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 19:30'), { target: { value: '19:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Duração de 5 horas' }));
    expect(screen.getByPlaceholderText('Ex.: 4')).toHaveValue('5');
    expect(screen.getByPlaceholderText('Ex.: 23:00')).toHaveValue('00:00');
  });

  it('a ficha que chega com início e término mostra a duração', () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    expect(screen.getByPlaceholderText('Ex.: 4')).toHaveValue('4');
  });

  it('mudar o término recalcula a duração', () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 23:00'), { target: { value: '00:30' } });
    expect(screen.getByPlaceholderText('Ex.: 4')).toHaveValue('5');
  });
});

describe('LeadForm: Responsável com quem ainda não tem acesso', () => {
  it('lista a equipe sem login com "(sem acesso)"', async () => {
    const antes = dados.usuarios;
    dados.usuarios = [
      { id: 'user-1', nome: 'Ana', perfil: 'gestor' },
      { id: 'user-2', nome: 'Sandra Vilela', perfil: 'financeiro', tem_login: false } as typeof antes[number],
    ];
    try {
      abrir(completo);
      const alvo = screen.getAllByRole('combobox').find((b) => (b.textContent ?? '').includes('Sem responsável'));
      if (!alvo) throw new Error('sem o dropdown do Responsável');
      fireEvent.click(alvo);
      expect(await screen.findByRole('option', { name: 'Sandra Vilela (sem acesso)' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Ana' })).toBeInTheDocument();
    } finally {
      dados.usuarios = antes;
    }
  });
});

describe('LeadForm: o Staff segue a equipe do evento', () => {
  const abrirCustos = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Interno' }));
    fireEvent.click(screen.getByRole('button', { name: 'Custos deste evento' }));
  };

  it('com alguém escalado, o Staff é o total da equipe, não se digita e vai para o banco', async () => {
    ficha.atual = { ...fichaCompleta, custo_staff: 999 };
    dados.equipe = [{ id: 'p1', empresa_id: 'emp-1', nome: 'Rui', diaria: 200, ativo: true, funcoes: [] }];
    dados.escala = ['p1'];
    dados.escalaChegou = true;
    try {
      abrir(completo);
      abrirCustos();
      const staff = screen.getByDisplayValue('R$ 200,00');
      expect(staff).toBeDisabled();
      // Salvar grava o total, e não o valor digitado antes.
      fireEvent.click(screen.getByRole('button', { name: 'Negócio' }));
      fireEvent.change(screen.getByDisplayValue('1 aninho da filha da Juliana'), { target: { value: 'Aniversário da Juliana' } });
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(store.salvarFicha).toHaveBeenCalled());
      expect(store.salvarFicha.mock.calls[0][0]).toMatchObject({ custo_staff: 200 });
    } finally {
      dados.equipe = [];
      dados.escala = [];
    }
  });

  it('sem ninguém escalado, o Staff continua digitado à mão', async () => {
    ficha.atual = { ...fichaCompleta, custo_staff: 999 };
    dados.escala = [];
    dados.escalaChegou = true;
    abrir(completo);
    abrirCustos();
    expect(screen.queryByDisplayValue('R$ 200,00')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Negócio' }));
    fireEvent.change(screen.getByDisplayValue('1 aninho da filha da Juliana'), { target: { value: 'Aniversário da Juliana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarFicha).toHaveBeenCalled());
    expect(store.salvarFicha.mock.calls[0][0]).toMatchObject({ custo_staff: 999 });
  });
});

describe('LeadForm: a equipe do evento na aba Interno', () => {
  it('mostra a equipe do evento com os convidados do negócio, entre quem conduz e os custos', () => {
    ficha.atual = fichaCompleta;
    dados.escala = [];
    dados.escalaChegou = true;
    abrir(completo);
    fireEvent.click(screen.getByRole('button', { name: 'Interno' }));
    const secoes = screen.getAllByRole('button', { expanded: true }).concat(screen.getAllByRole('button', { expanded: false }))
      .map((b) => b.textContent);
    expect(secoes).toEqual(expect.arrayContaining(['Atendimento e coordenação', 'Equipe do evento', 'Custos deste evento']));
    expect(screen.getByRole('button', { name: 'Equipe do evento' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('120 convidados')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Escolher quem trabalha no evento' })).toBeInTheDocument();
    // A ordem: quem conduz, quem trabalha, quanto custa.
    const titulos = ['Atendimento e coordenação', 'Equipe do evento', 'Custos deste evento']
      .map((t) => screen.getByRole('button', { name: t }));
    expect(titulos[0].compareDocumentPosition(titulos[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(titulos[1].compareDocumentPosition(titulos[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a escala que não carregou diz isso, em vez de "Carregando…" para sempre', () => {
    ficha.atual = fichaCompleta;
    dados.escalaChegou = false;
    dados.escalaFalhou = true;
    try {
      abrir(completo);
      fireEvent.click(screen.getByRole('button', { name: 'Interno' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a equipe deste evento');
      expect(screen.queryByText('Carregando a equipe do evento…')).toBeNull();
    } finally {
      dados.escalaChegou = true;
      dados.escalaFalhou = false;
    }
  });
});

describe('LeadForm: o Salvar só acende com mudança', () => {
  it('abrir sem mexer deixa o Salvar parado e meio transparente, com o porquê', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    await waitFor(() => expect(salvar).toBeDisabled());
    expect(salvar).toHaveAttribute('title', 'Nada mudou para salvar');
    // O do rodapé e o X do canto: os dois fecham.
    expect(screen.getAllByRole('button', { name: 'Fechar' })).toHaveLength(2);
  });

  it('mudou qualquer campo, ele acende; voltou ao que era, apaga de novo', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    await waitFor(() => expect(salvar).toBeDisabled());
    const titulo = screen.getByDisplayValue('1 aninho da filha da Juliana');
    fireEvent.change(titulo, { target: { value: 'Aniversário da Juliana' } });
    expect(salvar).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    fireEvent.change(titulo, { target: { value: '1 aninho da filha da Juliana' } });
    expect(salvar).toBeDisabled();
  });

  it('salvar não fecha a janela e apaga o Salvar até a próxima mudança', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    fireEvent.change(screen.getByDisplayValue('1 aninho da filha da Juliana'), { target: { value: 'Aniversário da Juliana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Negócio atualizado.'));
    expect(fechar).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled());
  });
});
