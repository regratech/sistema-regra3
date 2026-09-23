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
const cadeia = (): unknown => new Proxy(() => {}, {
  get: (_alvo, prop) => (prop === 'then'
    ? (ok: (v: unknown) => void) => ok({ data: null, error: null })
    : cadeia),
  apply: () => cadeia(),
});
const clienteFalso = { from: () => cadeia(), rpc: () => cadeia(), schema: () => clienteFalso, auth: { getUser: async () => ({ data: { user: null } }) } };
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso,
  urlDaTelaDeSenha: () => '',
}));

type Payload = Record<string, unknown>;
const store = vi.hoisted(() => ({
  salvarLead: vi.fn(async (_p: Record<string, unknown>) => 'lead-1'),
  salvarFicha: vi.fn(async (_p: Record<string, unknown>) => undefined),
  salvarCliente: vi.fn(async (_p: Record<string, unknown>) => ({ id: 'cli-1' })),
}));
vi.mock('@/lib/crm-store', () => store);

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
  escopo: { empresaAlvo: 'emp-1' },
}));
const ficha = dados as { atual: unknown; chegou: boolean; falhou: boolean };
dados.chegou = true;
dados.falhou = false;
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useClientes: () => ({ data: dados.clientes }),
  useTiposEvento: () => ({ data: dados.tipos }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useFicha: () => ({ data: dados.atual, isSuccess: dados.chegou, isError: dados.falhou }),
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
  hora_inicio: '19:30:00', hora_fim: null, cidade: 'Campinas',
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

const abrir = (l: Lead) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <LeadForm aberto lead={l} onFechar={vi.fn()} />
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

describe('LeadForm: a ficha em abas', () => {
  it('mostra as cinco abas do negócio', () => {
    abrir(lead);
    for (const nome of ['Negócio', 'Evento', 'Briefing', 'Estrutura', 'Interno']) {
      expect(screen.getByRole('button', { name: nome }), nome).toBeInTheDocument();
    }
  });

  it('o rodapé diz o que falta para sair de Novo lead', () => {
    abrir(lead);
    expect(screen.getByText(/Falta para sair de Novo lead/)).toBeInTheDocument();
    expect(screen.getByText(/tipo de evento, data desejada, convidados, local, cidade/)).toBeInTheDocument();
  });

  it('com a ficha completa o aviso some', () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    expect(screen.queryByText(/Falta para sair de Novo lead/)).not.toBeInTheDocument();
  });

  it('a aba Evento traz os campos que faltavam no negócio', () => {
    abrir(lead);
    fireEvent.click(screen.getByRole('button', { name: 'Evento' }));
    expect(screen.getByText('Horário de início')).toBeInTheDocument();
    expect(screen.getByText('Horário de término')).toBeInTheDocument();
    // O CEP vem ANTES do endereço e é ele que preenche o resto.
    expect(screen.getByText('CEP')).toBeInTheDocument();
    expect(screen.getByText('Logradouro')).toBeInTheDocument();
    expect(screen.getByText('Número')).toBeInTheDocument();
    expect(screen.getByText('Bairro')).toBeInTheDocument();
    expect(screen.getByText('Cidade')).toBeInTheDocument();
    expect(screen.getByText('UF')).toBeInTheDocument();
  });
});

describe('LeadForm: a trava de Novo lead', () => {
  it('não grava nada ao tentar avançar sem a coleta, e avisa o que falta', async () => {
    abrir(lead);
    await trocarEtapa('Novo lead', 'Qualificado');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain('Falta preencher');
    expect(toast.error.mock.calls[0][1]?.description).toContain('tipo de evento');
    expect(store.salvarLead).not.toHaveBeenCalled();
    expect(store.salvarFicha).not.toHaveBeenCalled();
  });

  it('marcar como perdido nunca depende da ficha', async () => {
    abrir(lead);
    await trocarEtapa('Novo lead', 'Perdido');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('com tudo preenchido, avança e grava a FICHA antes do negócio', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    await trocarEtapa('Novo lead', 'Qualificado');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarLead).toHaveBeenCalled());
    const ordemFicha = store.salvarFicha.mock.invocationCallOrder[0];
    const ordemLead = store.salvarLead.mock.invocationCallOrder[0];
    expect(ordemFicha).toBeLessThan(ordemLead);
    expect(store.salvarFicha.mock.calls[0][0]).toMatchObject({
      lead_id: 'lead-1', cidade: 'Campinas', hora_inicio: '19:30', tema: 'Boho',
      tipo_servico: ['Empratado'],
    });
    expect(store.salvarLead.mock.calls[0][0]).toMatchObject({ etapa_funil: 'qualificado' });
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

  it('negócio NOVO também não nasce fora de Novo lead sem a coleta', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LeadForm aberto lead={null} onFechar={vi.fn()} />
      </QueryClientProvider>,
    );
    // Cadastra o cliente na hora (o caminho de quem está no WhatsApp) e manda
    // o negócio direto para Qualificado, sem preencher nada da coleta.
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    fireEvent.change(screen.getByLabelText(/Nome do cliente/), { target: { value: 'Juliana' } });
    await trocarEtapa('Novo lead', 'Qualificado');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain('Falta preencher');
    expect(store.salvarLead).not.toHaveBeenCalled();
    expect(store.salvarCliente).not.toHaveBeenCalled();
  });

  it('hora pela metade segura o cartão em Novo lead', async () => {
    ficha.atual = { ...fichaCompleta, hora_inicio: null };
    abrir(completo);
    // A etapa muda antes: a aba Negócio (onde ela mora) sai da tela ao trocar
    // para a aba Evento.
    await trocarEtapa('Novo lead', 'Qualificado');
    fireEvent.click(screen.getByRole('button', { name: 'Evento' }));
    fireEvent.change(screen.getByPlaceholderText('Ex.: 19:30'), { target: { value: '19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][1]?.description).toContain('horário de início');
    expect(store.salvarLead).not.toHaveBeenCalled();
  });

  it('hora pela metade não vira valor no banco', async () => {
    ficha.atual = fichaCompleta;
    abrir(completo);
    fireEvent.click(screen.getByRole('button', { name: 'Evento' }));
    const hora = screen.getByPlaceholderText('Ex.: 23:00');
    fireEvent.change(hora, { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarFicha).toHaveBeenCalled());
    expect((store.salvarFicha.mock.calls[0][0] as Payload).hora_fim).toBeNull();
  });
});
