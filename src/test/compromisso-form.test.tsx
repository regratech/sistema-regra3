// O diálogo do compromisso e a baixa em dois toques da agenda comercial.
//
// O que este teste guarda:
//   1. trocar o tipo num compromisso novo sugere o meio e a duração do tipo
//      (degustação individual é presencial no buffet e dura 2 horas);
//   2. o início e o fim vão para o banco no fuso de Brasília (-03:00), nunca
//      pelo fuso de quem está com o navegador aberto;
//   3. Feito com um chip e Salvar dá baixa como realizado, com o resultado e
//      o próximo passo já sugerido;
//   4. Não compareceu dá baixa como nao_compareceu;
//   5. na degustação coletiva o horário, o meio, o local e o responsável dão
//      lugar ao campo Degustação: a opção diz dia, hora e vagas, a lotada não
//      se escolhe, salvar grava degustacao_id com o horário dela, e na baixa
//      o cliente troca de degustação em vez de remarcar;
//   6. a dica do horário da coletiva só manda remarcar a que ainda não
//      aconteceu (nem passou do fim, nem tem cliente com baixa).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Compromisso, Degustacao } from '@/lib/agenda';
import type { NovaDegustacaoDialogProps } from '@/components/crm/NovaDegustacaoDialog';

const toast = vi.hoisted(() => ({
  success: vi.fn((_t: string, _o?: { description?: string }) => {}),
  error: vi.fn((_t: string, _o?: { description?: string }) => {}),
  warning: vi.fn(), info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

// O cliente do banco não entra no teste (o de verdade fala com a rede já no import).
// Içado (vi.hoisted): a tela importa a disponibilidade da agenda, que importa
// o cliente já no carregamento, antes do corpo deste arquivo rodar.
const { clienteFalso } = vi.hoisted(() => {
  const cadeia = (): unknown => new Proxy(() => {}, {
    get: (_a, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok({ data: null, error: null }) : cadeia),
    apply: () => cadeia(),
  });
  const c: Record<string, unknown> = { from: () => cadeia(), rpc: () => cadeia(), auth: { getUser: async () => ({ data: { user: null } }) } };
  c.schema = () => c;
  return { clienteFalso: c };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: clienteFalso, cal: () => clienteFalso, db: () => clienteFalso, urlDaTelaDeSenha: () => '',
}));

const store = vi.hoisted(() => ({
  salvarCompromisso: vi.fn(async (p: Record<string, unknown>) => ({ id: 'novo-1', ...p })),
  mudarStatusCompromisso: vi.fn(async (_id: string, _s: string) => undefined),
  remarcarCompromisso: vi.fn(async (_id: string, _i: string, _f: string) => undefined),
  darBaixa: vi.fn(async (..._a: unknown[]) => 'proximo-1' as string | null),
  listarClientes: vi.fn(async () => []),
}));
vi.mock('@/lib/crm-store', () => store);

// Listas CONSTANTES: um array novo a cada render faria os efeitos rodarem sem parar.
const dados = vi.hoisted(() => ({
  empresa: { empresaId: 'emp-1', podeEditar: true },
  escopo: { empresaAlvo: 'emp-1', empresaFiltro: 'emp-1', podeEditar: true, podeCriar: true, verTodos: false },
  leads: [{
    id: 'lead-1', empresa_id: 'emp-1', cliente_id: 'cli-1', etapa_funil: 'qualificado',
    titulo: 'Casamento da Juliana', cliente: { id: 'cli-1', nome: 'Juliana', telefone: null, origem: null },
  }],
  usuarios: [{ id: 'user-1', nome: 'Carla Souza', perfil: 'gestor', tem_login: true }, { id: 'user-2', nome: 'Rui Chef', perfil: 'membro', tem_login: true }],
  // Todos os nomes, com e sem login: o Zé é de uma próxima ação antiga e não entra no sistema.
  nomes: [
    { id: 'user-1', nome: 'Carla Souza', tem_login: true },
    { id: 'user-2', nome: 'Rui Chef', tem_login: true },
    { id: 'user-antigo', nome: 'Zé Antigo', tem_login: false },
  ],
  vazio: [] as unknown[],
  meu: 'user-1',
  // As degustações como a view crm_degustacao_com_vagas devolve (em UTC).
  degustacoes: [] as Degustacao[],
  // A que o diálogo de nova degustação (de mentira) devolve ao salvar.
  novaColetiva: null as Degustacao | null,
}));
vi.mock('@/hooks/use-crm', () => ({
  useCrm: () => dados.empresa,
  useLeads: () => ({ data: dados.leads }),
  useClientes: () => ({ data: dados.vazio }),
  useFornecedores: () => ({ data: dados.vazio }),
  useUsuarios: () => ({ data: dados.usuarios }),
  useNomesUsuarios: () => ({ data: dados.nomes }),
  useFicha: () => ({ data: null, isSuccess: true }),
  useEventosOperacao: () => ({ data: dados.vazio }),
  useMeuUsuarioId: () => ({ data: dados.meu }),
  useCompromissosDoLead: () => ({ data: dados.vazio }),
  // A lista vem sem filtro de propósito: a tela é que tira a individual e a
  // de outro buffet.
  useDegustacoes: () => ({ data: dados.degustacoes, isLoading: false }),
  useDegustacao: (id: string | null | undefined) => ({
    data: id ? dados.degustacoes.find((d) => d.id === id) ?? null : undefined, isLoading: false,
  }),
  useClientesDaDegustacao: () => ({ data: dados.vazio }),
}));
vi.mock('@/contexts/CrmEscopoContext', () => ({ useEscopo: () => dados.escopo }));
// O botão do celular é de outra entrega; aqui só importa que o diálogo abre.
vi.mock('@/components/crm/PorNaMinhaAgenda', () => ({ default: () => null }));
// O diálogo da degustação nova é de outra frente: uma caixa que mostra o que
// recebeu e um botão que "salva" a degustação de mentira.
vi.mock('@/components/crm/NovaDegustacaoDialog', async () => {
  const { createElement } = await import('react');
  return {
    default: (p: NovaDegustacaoDialogProps) => (p.aberto
      ? createElement('div', { 'data-testid': 'nova-degustacao' },
        `nova ${p.empresaId} ${p.inicial?.data ?? ''} ${p.inicial?.hora ?? ''}`,
        createElement('button', { type: 'button', onClick: () => p.onSalva?.(dados.novaColetiva!) }, 'Criar de mentira'))
      : null),
  };
});

import CompromissoForm from '@/components/crm/CompromissoForm';
import BaixaRapida from '@/components/crm/BaixaRapida';

const comCliente = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {ui}
  </QueryClientProvider>,
);

/** O dropdown do app é um botão `combobox` com a escolha atual escrita dentro. */
const dropdownCom = (texto: string) => {
  const alvo = screen.getAllByRole('combobox').find((b) => (b.textContent ?? '').includes(texto));
  if (!alvo) throw new Error(`Nenhum dropdown mostrando "${texto}"`);
  return alvo;
};
const escolher = async (de: string, para: string) => {
  fireEvent.click(dropdownCom(de));
  fireEvent.click(await screen.findByRole('option', { name: para }));
  // Ao fechar, o Radix devolve o foco ao gatilho num setTimeout: sem esperar
  // por ele, o próximo dropdown aberto logo em seguida fecharia com esse foco.
  await act(() => new Promise((r) => setTimeout(r, 0)));
};

const abrirNovo = () => comCliente(
  <CompromissoForm
    aberto
    onFechar={vi.fn()}
    empresaId="emp-1"
    inicial={{ lead_id: 'lead-1', inicio: '2026-10-05T14:00:00-03:00' }}
  />,
);

const compromisso = (c: Partial<Compromisso> = {}): Compromisso => ({
  id: 'c-1', empresa_id: 'emp-1',
  inicio: '2026-10-05T14:00:00-03:00', fim: '2026-10-05T16:00:00-03:00',
  tipo: 'degustacao_individual', meio: 'presencial_buffet', motivo: null, local: null,
  lead_id: 'lead-1', cliente_id: 'cli-1', fornecedor_id: null,
  responsavel_usuario_id: 'user-1', participantes_usuario_ids: [],
  pessoas_cliente: 2, quem_decide: null, decisor_vem: null, restricoes: [],
  cozinha_precisa: false, cozinha_o_que: null, cozinha_pessoas: null, pacote: null, degustacao_id: null,
  origem: 'equipe', status: 'confirmado', confirmado_em: null, confirmado_por: null,
  resultado: null, classificacao: null, baixa_em: null, baixa_por: null,
  anterior_id: null, proximo_id: null, follow_up_seq: null, rascunho: null, sequencia: 0,
  cancelado_em: null, criado_por: null, criado_em: '2026-09-27T12:00:00Z', atualizado_em: '2026-09-27T12:00:00Z',
  cliente: { nome: 'Juliana' }, fornecedor: null, lead: { titulo: 'Casamento da Juliana', etapa_funil: 'visita' },
  ...c,
});

const abrirBaixa = (c: Compromisso = compromisso(), onEditar?: (c: Compromisso) => void) => comCliente(
  <BaixaRapida
    compromisso={c}
    onFechar={vi.fn()}
    nomeDoUsuario={(id) => (id === 'user-1' ? 'Carla Souza' : '')}
    onEditar={onEditar}
  />,
);

beforeEach(() => vi.clearAllMocks());

describe('CompromissoForm', () => {
  it('trocar o tipo para degustação individual sugere presencial no buffet e 2 horas', async () => {
    abrirNovo();
    // Novo compromisso nasce como follow up por WhatsApp de 15 minutos.
    expect(dropdownCom('WhatsApp')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Fim \*/)).toHaveValue('14:15');

    await escolher('Follow up', 'Degustação individual');

    expect(dropdownCom('Presencial no buffet')).toBeInTheDocument();
    expect(dropdownCom('2h')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Início \*/)).toHaveValue('14:00');
    expect(screen.getByLabelText(/^Fim \*/)).toHaveValue('16:00');
    // Os blocos da degustação aparecem; o do follow up some.
    expect(screen.getByText('Pessoas do cliente')).toBeInTheDocument();
    expect(screen.getByText('Cozinha')).toBeInTheDocument();
    expect(screen.queryByText('Rascunho da mensagem')).not.toBeInTheDocument();
    // O primeiro teste do arquivo monta tudo do zero: com a bateria inteira
    // rodando junto, passava dos 5 segundos de folga.
  }, 15000);

  it('salvar grava início e fim no fuso de Brasília, com o negócio e o responsável', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação individual');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    const payload = store.salvarCompromisso.mock.calls[0][0];
    expect(payload).toMatchObject({
      empresa_id: 'emp-1',
      inicio: '2026-10-05T14:00:00-03:00',
      fim: '2026-10-05T16:00:00-03:00',
      tipo: 'degustacao_individual',
      meio: 'presencial_buffet',
      lead_id: 'lead-1',
      cliente_id: null,
      responsavel_usuario_id: 'user-1',
      status: 'confirmado',
      origem: 'equipe',
      local: null,
    });
    expect(String(payload.inicio).endsWith('-03:00')).toBe(true);
    expect(String(payload.fim).endsWith('-03:00')).toBe(true);
    expect(toast.success).toHaveBeenCalledWith('Compromisso salvo');
  });

  it('mudar o início leva o fim junto, mantendo a duração', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação individual');
    fireEvent.change(screen.getByLabelText(/^Início \*/), { target: { value: '1530' } });
    expect(screen.getByLabelText(/^Fim \*/)).toHaveValue('17:30');
  });

  it('fim antes do início é no dia seguinte: a degustação das 23h termina à 1h do outro dia', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação individual');
    fireEvent.change(screen.getByLabelText(/^Início \*/), { target: { value: '2300' } });
    expect(screen.getByLabelText(/^Fim \*/)).toHaveValue('01:00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      inicio: '2026-10-05T23:00:00-03:00',
      fim: '2026-10-06T01:00:00-03:00',
    });
  });

  it('responsável sem acesso aparece marcado em vermelho e o Salvar fica travado', async () => {
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        compromisso={compromisso({ responsavel_usuario_id: 'user-antigo' })}
      />,
    );
    expect(dropdownCom('Zé Antigo (sem acesso)')).toBeInTheDocument();
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    await waitFor(() => expect(salvar).toBeDisabled());
    expect(salvar).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(dropdownCom('Zé Antigo (sem acesso)').closest('label')).toHaveAttribute('data-falta', 'true');
    fireEvent.click(salvar);
    expect(store.salvarCompromisso).not.toHaveBeenCalled();
  });

  it('o erro do banco (conflito de horário) vai para o aviso como veio', async () => {
    store.salvarCompromisso.mockRejectedValueOnce({
      message: 'Esse horário já está ocupado: degustação individual em 05/10 às 14:00 com Juliana',
      code: '23P01',
    });
    abrirNovo();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain('Esse horário já está ocupado');
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('BaixaRapida', () => {
  it('Feito com um chip e Salvar dá baixa como realizado, com o resultado e o próximo passo', async () => {
    abrirBaixa();
    fireEvent.click(screen.getByRole('button', { name: 'Feito' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gostou' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(store.darBaixa).toHaveBeenCalled());
    const [id, status, resultado, classificacao, proxima] = store.darBaixa.mock.calls[0] as [
      string, string, string, string | null, Record<string, unknown>,
    ];
    expect(id).toBe('c-1');
    expect(status).toBe('realizado');
    expect(resultado).toBe('Gostou');
    expect(classificacao).toBeNull();
    // A sugestão: follow up 1 por WhatsApp às 10h de Brasília, num dia útil.
    expect(proxima).toMatchObject({ tipo: 'follow_up', meio: 'whatsapp', follow_up_seq: '1' });
    expect(String(proxima.inicio)).toMatch(/T10:00:00-03:00$/);
    expect(String(proxima.fim)).toMatch(/T10:15:00-03:00$/);
    const dia = new Date(String(proxima.inicio)).getUTCDay();
    expect([0, 6]).not.toContain(dia);
    expect(toast.success).toHaveBeenCalledWith('Baixa registrada');
  });

  it('o próximo passo não oferece a degustação coletiva, que se marca pela agenda', async () => {
    // O banco cria o próximo passo sem degustacao_id, e a coletiva sem ela é
    // recusada, desfazendo a baixa inteira. A individual o banco cria sozinho.
    abrirBaixa();
    fireEvent.click(screen.getByRole('button', { name: 'Feito' }));
    fireEvent.click(dropdownCom('Follow up'));
    const opcoes = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(opcoes).toContain('Degustação individual');
    expect(opcoes).toContain('Visita ao espaço');
    expect(opcoes).not.toContain('Degustação coletiva');
    expect(screen.getByRole('button', { name: 'Sobre: Tipo' })).toBeInTheDocument();
  });

  it('Não compareceu dá baixa como nao_compareceu e avisa que o negócio volta', async () => {
    abrirBaixa();
    fireEvent.click(screen.getByRole('button', { name: 'Não compareceu' }));
    expect(screen.getByText(/volta para Qualificado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar falta' }));

    await waitFor(() => expect(store.darBaixa).toHaveBeenCalled());
    expect(store.darBaixa.mock.calls[0].slice(0, 2)).toEqual(['c-1', 'nao_compareceu']);
  });

  it('o resumo diz quando, onde, quem conduz e o status', () => {
    abrirBaixa();
    const resumo = screen.getByRole('region', { name: 'Compromisso' });
    expect(within(resumo).getByText('Juliana')).toBeInTheDocument();
    expect(within(resumo).getByText('Degustação individual')).toBeInTheDocument();
    expect(within(resumo).getByText('Confirmado')).toBeInTheDocument();
    expect(within(resumo).getByText(/14h às 16h$/)).toBeInTheDocument();
    expect(within(resumo).getByText('Presencial no buffet')).toBeInTheDocument();
    expect(within(resumo).getByText('Carla Souza')).toBeInTheDocument();
  });

  it('"Editar compromisso" entrega o compromisso para quem abre o formulário', () => {
    const onEditar = vi.fn();
    abrirBaixa(compromisso(), onEditar);
    fireEvent.click(screen.getByRole('button', { name: 'Editar compromisso' }));
    expect(onEditar).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-1' }));
    // Cancelar continua no rodapé, ao lado.
    expect(screen.getByRole('button', { name: 'Cancelar compromisso' })).toBeInTheDocument();
  });

  it('sem quem abra o formulário, a baixa não oferece editar', () => {
    abrirBaixa();
    expect(screen.queryByRole('button', { name: 'Editar compromisso' })).toBeNull();
  });

  it('Remarcar mantém a duração e grava no fuso de Brasília', async () => {
    abrirBaixa();
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));
    // Pelo placeholder: o rótulo "Nova hora" tem o "i", que é o primeiro controle dele.
    fireEvent.change(screen.getByPlaceholderText('Ex.: 14:00'), { target: { value: '1600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar novo horário' }));

    await waitFor(() => expect(store.remarcarCompromisso).toHaveBeenCalled());
    expect(store.remarcarCompromisso).toHaveBeenCalledWith(
      'c-1', '2026-10-05T16:00:00-03:00', '2026-10-05T18:00:00-03:00',
    );
  });
});

describe('CompromissoForm: marcar a degustação ou visita (arrasto no funil)', () => {
  const abrirVisita = (c: Compromisso | null = null) => comCliente(
    <CompromissoForm
      aberto
      onFechar={vi.fn()}
      empresaId="emp-1"
      compromisso={c}
      inicial={c ? undefined : {
        lead_id: 'lead-1', tipo: 'degustacao_individual', status: 'confirmado',
        inicio: '2026-10-05T14:00:00-03:00',
      }}
      marcarVisita
    />,
  );

  it('o título diz o que é e o tipo fica entre degustação e visita', async () => {
    abrirVisita();
    expect(screen.getByRole('heading', { name: /Marcar a degustação ou visita/ })).toBeInTheDocument();
    fireEvent.click(dropdownCom('Degustação individual'));
    const opcoes = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(opcoes).toEqual(['Degustação individual', 'Degustação coletiva', 'Visita ao espaço']);
  });

  it('salvar grava a degustação já confirmada', async () => {
    abrirVisita();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e mover' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      lead_id: 'lead-1', tipo: 'degustacao_individual', status: 'confirmado',
      inicio: '2026-10-05T14:00:00-03:00',
    });
  });

  it('o aviso de salvo leva o botão de quem chamou (o funil: Ver na agenda)', async () => {
    const irParaAgenda = vi.fn();
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        inicial={{ lead_id: 'lead-1', tipo: 'degustacao_individual', status: 'confirmado', inicio: '2026-10-05T14:00:00-03:00' }}
        marcarVisita
        acaoAoSalvar={{ label: 'Ver na agenda', onClick: irParaAgenda }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e mover' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const opcoes = toast.success.mock.calls[0][1] as { action: { label: string; onClick: () => void } };
    expect(opcoes.action.label).toBe('Ver na agenda');
    opcoes.action.onClick();
    expect(irParaAgenda).toHaveBeenCalledWith(expect.objectContaining({ id: 'novo-1', inicio: '2026-10-05T14:00:00-03:00' }));
  });

  it('o pedido da IA abre para confirmar: salvar confirma, sem o botão Confirmar à parte', async () => {
    abrirVisita(compromisso({ status: 'solicitado', origem: 'ia' }));
    expect(screen.queryByRole('button', { name: /^Confirmar$/ })).toBeNull();
    // O pedido é do negócio arrastado: não dá para trocar para outro, nem para cliente.
    expect(screen.queryByRole('button', { name: 'Cliente' })).toBeNull();
    expect(dropdownCom('Casamento da Juliana')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e mover' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({ id: 'c-1', status: 'confirmado' });
  });
});

// ── Degustação coletiva ────────────────────────────────────────────────────

const coletiva = (p: Partial<Degustacao> & { id: string; inicio: string; fim: string }): Degustacao => ({
  empresa_id: 'emp-1', tipo: 'degustacao_coletiva', meio: 'presencial_buffet', local: null,
  responsavel_usuario_id: 'user-2', participantes_usuario_ids: [], vagas: 8, status: 'ativa',
  cancelado_em: null, observacoes: null, sequencia: 0, operacao_id: 'op-1', criado_por: null,
  criado_em: '2026-09-20T12:00:00Z', atualizado_em: '2026-09-20T12:00:00Z',
  inscritos: 0, confirmados: 0, pedidos: 0,
  ...p,
});
// Em UTC, como o banco devolve: 17h UTC é 14h de Brasília.
const SABADO = coletiva({
  id: 'deg-sab', inicio: '2026-10-03T17:00:00+00:00', fim: '2026-10-03T19:00:00+00:00', inscritos: 3, confirmados: 3,
});
const QUINTA = coletiva({
  id: 'deg-qui', inicio: '2026-10-08T22:00:00+00:00', fim: '2026-10-09T00:00:00+00:00', vagas: 6,
  local: 'Salão de cima', responsavel_usuario_id: 'user-1',
});
const LOTADA = coletiva({
  id: 'deg-lotada', inicio: '2026-10-10T13:00:00+00:00', fim: '2026-10-10T15:00:00+00:00', inscritos: 8, confirmados: 8,
});
// Estas duas não entram na lista: a individual é de um cliente só, e a outra é de outro buffet.
const INDIVIDUAL = coletiva({
  id: 'deg-ind', tipo: 'degustacao_individual', vagas: 1, inscritos: 1,
  inicio: '2026-10-04T13:00:00+00:00', fim: '2026-10-04T15:00:00+00:00',
});
const OUTRO_BUFFET = coletiva({
  id: 'deg-outro', empresa_id: 'emp-2', inicio: '2026-10-05T13:00:00+00:00', fim: '2026-10-05T15:00:00+00:00',
});

const clienteDaColetiva = (d: Degustacao, c: Partial<Compromisso> = {}) => compromisso({
  tipo: 'degustacao_coletiva', degustacao_id: d.id, inicio: d.inicio, fim: d.fim,
  meio: d.meio, local: d.local, responsavel_usuario_id: d.responsavel_usuario_id, ...c,
});

const opcoesAbertas = async (de: string) => {
  fireEvent.click(dropdownCom(de));
  return screen.findAllByRole('option');
};

describe('CompromissoForm: degustação coletiva', () => {
  beforeEach(() => {
    dados.degustacoes = [LOTADA, INDIVIDUAL, SABADO, OUTRO_BUFFET, QUINTA];
    dados.novaColetiva = null;
  });
  afterEach(() => { dados.degustacoes = []; });

  it('o tipo coletiva troca o horário, o meio, o local e o responsável pelo campo Degustação', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');

    expect(dropdownCom('Escolha a degustação coletiva')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nova degustação coletiva/ })).toBeInTheDocument();
    for (const campo of ['Dia *', 'Início *', 'Duração', 'Fim *', 'Responsável *']) {
      expect(screen.queryByLabelText(campo)).toBeNull();
    }
    expect(screen.getAllByRole('combobox').some((b) => /WhatsApp|Presencial/.test(b.textContent ?? ''))).toBe(false);
    expect(screen.queryByText('Participantes')).toBeNull();
    expect(screen.queryByText('No buffet')).toBeNull();
    // O que é de cada cliente continua.
    expect(screen.getByText('Pessoas do cliente')).toBeInTheDocument();
    expect(screen.getByText('Cozinha')).toBeInTheDocument();
  });

  it('a opção diz dia, hora e vagas; só as coletivas deste buffet, pela data; a lotada não se escolhe', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');
    const opcoes = await opcoesAbertas('Escolha a degustação coletiva');

    expect(opcoes.map((o) => o.textContent)).toEqual([
      'sáb 03/10 · 14h · 3 de 8 vagas',
      'qui 08/10 · 19h · 0 de 6 vagas',
      'sáb 10/10 · 10h · 8 de 8 vagaslotada',
    ]);
    const lotada = opcoes[2];
    expect(lotada).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(lotada);
    // Continua sem escolha: salvar pede a degustação.
    expect(dropdownCom('Escolha a degustação coletiva')).toBeInTheDocument();
  });

  it('escolhida, mostra o dia, a hora, o local e o responsável dela, e salvar grava degustacao_id com o horário dela', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');
    await escolher('Escolha a degustação coletiva', 'sáb 03/10 · 14h · 3 de 8 vagas');

    expect(screen.getByText('sáb 03/10, das 14h às 16h')).toBeInTheDocument();
    expect(screen.getByText('No buffet · Responsável: Rui Chef · 3 de 8 vagas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sobre o horário da degustação' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      tipo: 'degustacao_coletiva',
      degustacao_id: 'deg-sab',
      inicio: SABADO.inicio,
      fim: SABADO.fim,
      meio: 'presencial_buffet',
      responsavel_usuario_id: 'user-2',
      lead_id: 'lead-1',
      status: 'confirmado',
    });
  });

  it('sem degustação escolhida o campo fica em vermelho e o Salvar travado', async () => {
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(salvar).toBeDisabled();
    expect(salvar).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.getByText('Degustação *').parentElement).toHaveAttribute('data-falta', 'true');
    fireEvent.click(salvar);
    expect(store.salvarCompromisso).not.toHaveBeenCalled();
  });

  it('sem nenhuma coletiva marcada o campo diz isso e o botão de criar fica à mão', async () => {
    dados.degustacoes = [INDIVIDUAL, OUTRO_BUFFET];
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');
    expect(screen.getByText('Nenhuma degustação coletiva marcada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nova degustação coletiva/ })).toBeInTheDocument();
  });

  it('o inicial com degustacao_id (o "Pôr cliente" do painel) já vem escolhido', async () => {
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        inicial={{ lead_id: 'lead-1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-sab' }}
      />,
    );
    expect(dropdownCom('sáb 03/10 · 14h · 3 de 8 vagas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({ degustacao_id: 'deg-sab', inicio: SABADO.inicio });
  });

  it('"Nova degustação coletiva" abre o diálogo com o dia e a hora do formulário, e a criada fica escolhida', async () => {
    dados.novaColetiva = coletiva({ id: 'deg-nova', inicio: '2026-10-12T17:00:00+00:00', fim: '2026-10-12T19:00:00+00:00' });
    abrirNovo();
    await escolher('Follow up', 'Degustação coletiva');
    expect(screen.queryByTestId('nova-degustacao')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Nova degustação coletiva/ }));
    expect(screen.getByTestId('nova-degustacao')).toHaveTextContent('nova emp-1 2026-10-05 14:00');

    fireEvent.click(screen.getByRole('button', { name: 'Criar de mentira' }));
    expect(screen.queryByTestId('nova-degustacao')).toBeNull();
    // Ainda não está na lista (a consulta não voltou), mas já está escolhida.
    expect(dropdownCom('seg 12/10 · 14h · 0 de 8 vagas')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({ degustacao_id: 'deg-nova', inicio: '2026-10-12T17:00:00+00:00' });
  });

  it('trocar o tipo da coletiva para outro manda degustacao_id nulo', async () => {
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        inicial={{ lead_id: 'lead-1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-sab', inicio: '2026-10-05T14:00:00-03:00' }}
      />,
    );
    await escolher('Degustação coletiva', 'Visita ao espaço');
    // O horário volta a ser do compromisso.
    expect(screen.getByLabelText(/^Início \*/)).toHaveValue('14:00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      tipo: 'visita_espaco', degustacao_id: null, inicio: '2026-10-05T14:00:00-03:00',
    });
  });

  it('editar a individual mantém a degustação dela (o banco não cria outra)', async () => {
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        compromisso={compromisso({ degustacao_id: 'deg-ind' })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      id: 'c-1', tipo: 'degustacao_individual', degustacao_id: 'deg-ind',
    });
  });

  it('cliente de coletiva: o campo continua para trocar, e a lotada de onde ele está segue escolhível', async () => {
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(LOTADA)} />,
    );
    expect(screen.queryByLabelText(/^Início \*/)).toBeNull();
    const opcoes = await opcoesAbertas('sáb 10/10 · 10h · 8 de 8 vagas');
    const daVez = opcoes.find((o) => o.textContent?.startsWith('sáb 10/10'))!;
    expect(daVez).not.toHaveAttribute('aria-disabled', 'true');
    expect(daVez.textContent).not.toContain('lotada');

    fireEvent.click(opcoes.find((o) => o.textContent?.startsWith('sáb 03/10'))!);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      id: 'c-1', degustacao_id: 'deg-sab', inicio: SABADO.inicio,
    });
  });

  it('cliente de coletiva: cancelar diz "Tirar da degustação" e avisa que a vaga fica livre', async () => {
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(SABADO)} />,
    );
    expect(screen.queryByRole('button', { name: /Cancelar compromisso/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tirar da degustação/ }));

    const caixa = await screen.findByRole('dialog', { name: /Tirar da degustação\?/ });
    expect(within(caixa).getByText(/a vaga dele fica livre/)).toBeInTheDocument();
    fireEvent.click(within(caixa).getByRole('button', { name: 'Tirar da degustação' }));

    await waitFor(() => expect(store.mudarStatusCompromisso).toHaveBeenCalledWith('c-1', 'cancelado'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('O cliente saiu da degustação'));
  });

  it('no arrasto do funil a coletiva é uma das três opções e funciona igual', async () => {
    comCliente(
      <CompromissoForm
        aberto
        onFechar={vi.fn()}
        empresaId="emp-1"
        inicial={{ lead_id: 'lead-1', tipo: 'degustacao_individual', status: 'confirmado', inicio: '2026-10-05T14:00:00-03:00' }}
        marcarVisita
      />,
    );
    await escolher('Degustação individual', 'Degustação coletiva');
    await escolher('Escolha a degustação coletiva', 'qui 08/10 · 19h · 0 de 6 vagas');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e mover' }));
    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      lead_id: 'lead-1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-qui', status: 'confirmado',
      inicio: QUINTA.inicio, local: 'Salão de cima', responsavel_usuario_id: 'user-1',
    });
  });
});

describe('CompromissoForm: a dica do horário da coletiva', () => {
  // Só o Date é de mentira: a SABADO (03/10, das 14h às 16h) é futura ou passada conforme o teste.
  const agora = (iso: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
  };
  afterEach(() => {
    vi.useRealTimers();
    dados.degustacoes = [];
  });

  const dicaAberta = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sobre o horário da degustação' }));
    return (await screen.findByText(/O dia, a hora, o local e o responsável são os da degustação/)).textContent;
  };

  it('antes de acontecer, a dica manda remarcar na agenda', async () => {
    agora('2026-09-28T12:00:00Z');
    dados.degustacoes = [SABADO];
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(SABADO)} />,
    );
    expect(await dicaAberta()).toContain('Para mudar, remarque a degustação na agenda.');
  });

  it('passou do fim: com um pedido que sobrou, a dica não manda remarcar, que o painel já não oferece', async () => {
    agora('2026-09-28T12:00:00Z');
    const passada = coletiva({
      id: 'deg-passada', inicio: '2026-09-25T17:00:00+00:00', fim: '2026-09-25T19:00:00+00:00', inscritos: 1, pedidos: 1,
    });
    dados.degustacoes = [passada];
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(passada, { status: 'solicitado' })} />,
    );
    const dica = await dicaAberta();
    expect(dica).toBe('O dia, a hora, o local e o responsável são os da degustação, iguais para todos os clientes dela.');
    expect(dica).not.toContain('remarque');
  });

  it('antes do fim, um cliente com baixa já basta para a dica não mandar remarcar', async () => {
    agora('2026-10-03T18:00:00Z');
    // Dois inscritos e um só pendente: o outro já teve baixa.
    const comBaixa = { ...SABADO, inscritos: 2, confirmados: 1 };
    dados.degustacoes = [comBaixa];
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(comBaixa, { status: 'realizado' })} />,
    );
    expect(await dicaAberta()).not.toContain('remarque');
  });

  it('na cancelada a dica também não manda remarcar', async () => {
    agora('2026-09-28T12:00:00Z');
    const cancelada = { ...SABADO, status: 'cancelada' as const, inscritos: 0, confirmados: 0 };
    dados.degustacoes = [cancelada];
    comCliente(
      <CompromissoForm aberto onFechar={vi.fn()} empresaId="emp-1" compromisso={clienteDaColetiva(cancelada, { status: 'cancelado' })} />,
    );
    expect(await dicaAberta()).not.toContain('remarque');
  });
});

describe('BaixaRapida: cliente de degustação coletiva', () => {
  beforeEach(() => {
    // Só o Date é de mentira: "sáb 03/10" em vez de "amanhã", qualquer que seja o dia do teste.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-28T12:00:00Z'));
    dados.degustacoes = [SABADO, QUINTA, LOTADA];
  });
  afterEach(() => {
    vi.useRealTimers();
    dados.degustacoes = [];
  });

  it('o cabeçalho diz a degustação e "Remarcar" vira "Trocar de degustação"', async () => {
    abrirBaixa(clienteDaColetiva(SABADO));
    const resumo = screen.getByRole('region', { name: 'Compromisso' });
    expect(within(resumo).getByText('Degustação coletiva')).toBeInTheDocument();
    expect(within(resumo).getByText(/Sáb 03\/10, 14h às 16h$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Feito' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Não compareceu' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remarcar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tirar da degustação' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trocar de degustação' }));
    expect(screen.getByRole('heading', { name: 'Trocar de degustação' })).toBeInTheDocument();
    // A de agora não entra na lista; a lotada entra, mas não se escolhe.
    const opcoes = await opcoesAbertas('Escolha a degustação coletiva');
    expect(opcoes.map((o) => o.textContent)).toEqual([
      'qui 08/10 · 19h · 0 de 6 vagas',
      'sáb 10/10 · 10h · 8 de 8 vagaslotada',
    ]);
    fireEvent.click(opcoes[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar a troca' }));

    await waitFor(() => expect(store.salvarCompromisso).toHaveBeenCalled());
    expect(store.salvarCompromisso.mock.calls[0][0]).toMatchObject({
      id: 'c-1', tipo: 'degustacao_coletiva', degustacao_id: 'deg-qui',
      inicio: QUINTA.inicio, fim: QUINTA.fim, local: 'Salão de cima', responsavel_usuario_id: 'user-1',
    });
    expect(store.remarcarCompromisso).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Cliente trocado de degustação'));
  });

  it('trocar sem escolher a nova deixa o Salvar travado e não grava', async () => {
    abrirBaixa(clienteDaColetiva(SABADO));
    fireEvent.click(screen.getByRole('button', { name: 'Trocar de degustação' }));
    const salvar = screen.getByRole('button', { name: 'Salvar a troca' });
    expect(salvar).toBeDisabled();
    expect(salvar).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    fireEvent.click(salvar);
    expect(store.salvarCompromisso).not.toHaveBeenCalled();
  });

  it('"Tirar da degustação" cancela só o compromisso deste cliente', async () => {
    abrirBaixa(clienteDaColetiva(SABADO));
    fireEvent.click(screen.getByRole('button', { name: 'Tirar da degustação' }));
    const caixa = await screen.findByRole('dialog', { name: /Tirar da degustação\?/ });
    fireEvent.click(within(caixa).getByRole('button', { name: 'Tirar da degustação' }));
    await waitFor(() => expect(store.mudarStatusCompromisso).toHaveBeenCalledWith('c-1', 'cancelado'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('O cliente saiu da degustação'));
  });
});
