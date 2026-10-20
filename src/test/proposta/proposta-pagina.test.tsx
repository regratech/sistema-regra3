// A proposta para o cliente dentro do orçamento (16/10/2026, pedido da dona:
// "coloca as abas de montar proposta já aqui no orçamento"). O orçamento salvo
// abre com as abas da proposta; os horários obrigatórios travam a proposta
// (não a simulação); o Evento é o do negócio (e volta para ele no Salvar) ou,
// sem negócio, completa com a operação; as restrições entram no resumo; e o
// Baixar PDF pergunta o canal, gera, baixa e registra no histórico.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HeaderActionsProvider, useHeaderActions } from '@/contexts/HeaderActionsContext';
import { calcularOrcamento, orcamentoNovo, type ItemDoOrcamento, type Orcamento } from '@/lib/precificacao';
import type { PropostaVisual } from '@/lib/proposta-store';

// O banco: o cliente do orçamento e o nome do buffet no cadastro.
const linhas: Record<string, unknown> = {
  dim_cliente: { id: 'c0', nome: 'Ana Souza', telefone: '+5519999990000', email: 'ana@x.com' },
  empresa: { id: 'emp1', nome: 'Buffet Sabor' },
};
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({}),
  db: () => ({
    from: (tabela: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: linhas[tabela] ?? null, error: null }) }) }),
    }),
  }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'ana@buffet.com', user_metadata: {} } }) }));
const SEM: never[] = [];
const PRECOS = { produtos: [], porProduto: new Map(), regiao: null, carregando: false };
vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: false, empresaId: 'emp1', podeEditar: true, pronto: true, carregando: false, erro: null }),
  useReceitas: () => ({ data: SEM }),
  useItensDasFichas: () => ({ data: SEM }),
  usePrecosDeReferencia: () => PRECOS,
}));

const item = (nome: string, categoria: string): ItemDoOrcamento => ({
  receita_id: nome, nome, categoria, medida: 'g', porcao: 100, fator_correcao: 1, custo_unidade: 0.02,
});
const ITENS = [item('Risoto de limão', 'Risotos'), item('Brigadeiro', 'Doces finos')];
const orcamentoDe = (extra: Partial<Orcamento> = {}): Orcamento => ({
  ...orcamentoNovo({ empresaId: 'emp1' }), id: 'orc-1', codigo: 7, nome: 'Casamento', cliente_id: 'c0', convidados: 100, data_evento: '2026-12-12', ...extra,
});
let orcamento = orcamentoDe();
const salvarOrcamento = vi.fn(async (..._a: unknown[]) => 'orc-1');
vi.mock('@/lib/precificacao-store', () => ({
  buscarOrcamento: vi.fn(async () => ({ orcamento, itens: ITENS, equipe: [] })),
  percentuaisDoFinanceiro: vi.fn(async () => ({ margem: null, imposto: null })),
  negociosParaOrcar: vi.fn(async () => [
    { id: 'n1', codigo: 12, titulo: 'Casamento', cliente_id: 'c0', cliente: 'Ana Souza', data_desejada: '2026-12-12', convidados: 100, etapa: 'proposta' },
  ]),
  clientesParaOrcar: vi.fn(async () => [{ id: 'c0', codigo: 3, nome: 'Ana Souza', telefone: null }]),
  equipeDoBuffet: vi.fn(async () => []),
  despesaFixaDoFinanceiro: vi.fn(async () => null),
  codigoDoOrcamento: vi.fn(async () => 7),
  listarEquipePadrao: vi.fn(async () => []),
  buscarPadraoDoOrcamento: vi.fn(async () => null),
  salvarPadraoDoOrcamento: vi.fn(async () => {}),
  salvarEquipePadrao: vi.fn(async () => {}),
  salvarOrcamento: (...a: unknown[]) => salvarOrcamento(...a),
  registrarOrcamentoNoHistorico: vi.fn(async () => 'cliente' as const),
}));
vi.mock('@/lib/orcamento-pdf', () => ({
  gerarPdfDoOrcamento: vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' })),
  nomeDoArquivo: () => 'orcamento.pdf',
}));

let gravada: PropostaVisual | null = null;
const salvarPropostaVisual = vi.fn(async (_v: PropostaVisual) => {});
vi.mock('@/lib/proposta-store', async (original) => ({
  ...(await original<typeof import('@/lib/proposta-store')>()),
  buscarPropostaVisual: vi.fn(async () => gravada),
  salvarPropostaVisual: (v: PropostaVisual) => salvarPropostaVisual(v),
  buscarPerfilDoBuffet: vi.fn(async () => null),
  enderecosDasFotos: vi.fn(async () => ({})),
  enviarFotoDaProposta: vi.fn(async () => 'emp1/foto.jpg'),
  listarAdicionais: vi.fn(async () => []),
}));

// O negócio, o cliente e a operação do evento.
const salvarFicha = vi.fn(async (..._a: unknown[]) => {});
const salvarLead = vi.fn(async (..._a: unknown[]) => 'n1');
vi.mock('@/lib/crm-store', async (original) => ({
  ...(await original<typeof import('@/lib/crm-store')>()),
  salvarFicha: (...a: unknown[]) => salvarFicha(...a),
  salvarLead: (...a: unknown[]) => salvarLead(...a),
}));
const NEGOCIO = {
  lead: {
    id: 'n1', empresa_id: 'emp1', cliente_id: 'c0', codigo: 12, titulo: 'Casamento', tipo_evento_id: 't1', tipo_evento_outro: null,
    local_evento: 'Salão Jardim, Rua A, 10, Centro, Campinas/SP',
  },
  ficha: {
    lead_id: 'n1', hora_inicio: '19:00:00', hora_fim: '23:00:00', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Campinas',
    uf: 'SP', cep: null, complemento: null, tipo_servico: ['Coquetel'], tipo_servico_obs: null, restricoes: ['Glúten'],
    restricoes_obs: 'Prima alérgica a camarão', bebidas: [], bebidas_obs: null,
  },
};
const OPERACAO = {
  id: 'op1', codigo: 48, name: 'Casamento Ana', event_date: '2026-12-12', local_evento: 'Chácara Bela Vista', convidados: 120,
  notes: 'Noiva quer o bolo às 22h', lead_id: null, cliente_id: 'c0', tipo_key: 'casamento',
};
const operacaoDoEvento = vi.fn(async (..._a: unknown[]): Promise<unknown> => null);
vi.mock('@/lib/evento-do-orcamento', async (original) => ({
  ...(await original<typeof import('@/lib/evento-do-orcamento')>()),
  carregarNegocio: vi.fn(async () => NEGOCIO),
  carregarClienteDoEvento: vi.fn(async () => ({
    id: 'c0', nome: 'Ana Souza', telefone: '+5519999990000', email: 'ana@x.com', restricoes: ['Lactose'], restricoesObs: '', preferencias: 'Gosta de massas',
  })),
  tiposDeEvento: vi.fn(async () => [{ id: 't1', nome: 'Casamento' }, { id: 't2', nome: 'Aniversário' }, { id: 't9', nome: 'Outro' }]),
  operacaoDoEvento: (...a: unknown[]) => operacaoDoEvento(...a),
}));

// O PDF como arquivo e o histórico (de outra frente): aqui só as chamadas.
const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
const gerarPdfDaProposta = vi.fn(async (..._a: unknown[]) => pdf);
const gerarPdfDoResumo = vi.fn(async (..._a: unknown[]) => pdf);
const baixarArquivo = vi.fn((..._a: unknown[]) => {});
vi.mock('@/proposta/gerar-pdf', () => ({
  gerarPdfDaProposta: (...a: unknown[]) => gerarPdfDaProposta(...a),
  gerarPdfDoResumo: (...a: unknown[]) => gerarPdfDoResumo(...a),
  baixarArquivo: (...a: unknown[]) => baixarArquivo(...a),
}));
const registrarPropostaEnviada = vi.fn(async (..._a: unknown[]) => 'cliente' as const);
vi.mock('@/lib/proposta-historico', async (original) => ({
  ...(await original<typeof import('@/lib/proposta-historico')>()),
  registrarPropostaEnviada: (...a: unknown[]) => registrarPropostaEnviada(...a),
}));

// A impressão não espera as fotos do modelo (o jsdom não carrega imagem).
vi.mock('@/proposta/esperar-fontes-e-fotos', () => ({ esperarFontesEFotos: async () => {} }));

const { default: OrcamentoPage } = await import('@/pages/produtos/OrcamentoPage');
const { default: PropostaImpressaoPage } = await import('@/pages/produtos/PropostaImpressaoPage');

function Cabecalho() {
  return <div data-testid="cabecalho">{useHeaderActions()}</div>;
}

function abrir(aba = 'evento') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[`/produtos/precificacao/orc-1?aba=${aba}`]}>
          <Cabecalho />
          <Routes>
            <Route path="/produtos/precificacao/:id" element={<OrcamentoPage />} />
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const ESPERA = { timeout: 15_000 };
const botaoSalvar = () => within(screen.getByTestId('cabecalho')).getByRole('button', { name: 'Salvar' });
const aba = (nome: string) => screen.getByRole('button', { name: nome });
const preencherHorarios = () => {
  fireEvent.change(screen.getByLabelText('Horário de início'), { target: { value: '19:30' } });
  fireEvent.change(screen.getByLabelText('Horário final'), { target: { value: '23:30' } });
};
/** Salvar pergunta o tipo: escolhe na janela. */
const salvarComo = async (tipo: 'Simulação' | 'Proposta') => {
  fireEvent.click(botaoSalvar());
  const janela = within(await screen.findByRole('dialog', {}, ESPERA));
  fireEvent.click(janela.getByRole('button', { name: new RegExp(`^${tipo}`) }));
};
const VISUAL_GRAVADO = (extra: Partial<PropostaVisual> = {}): PropostaVisual => ({
  orcamento_id: 'orc-1', modelo_id: 'modelo-01', documento: 'modelo', paginas_desligadas: [], momentos: [], textos: {}, fotos: {}, cores: {},
  adicionais: {}, selos: {}, evento: { horario: '19:30', horarioFim: '23:30' }, adicionais_escolhidos: [], ...extra,
});

describe('a proposta nas abas do orçamento', { timeout: 60_000 }, () => {
  beforeEach(() => {
    [salvarPropostaVisual, salvarOrcamento, salvarFicha, salvarLead, gerarPdfDaProposta, gerarPdfDoResumo, baixarArquivo, registrarPropostaEnviada]
      .forEach((f) => f.mockClear());
    operacaoDoEvento.mockReset();
    operacaoDoEvento.mockResolvedValue(null);
    gravada = null;
    orcamento = orcamentoDe();
  });

  it('abre com as abas da proposta e o Visual mostra os modelos', async () => {
    abrir('visual');
    expect(await screen.findByRole('radiogroup', { name: 'Modelos da proposta' }, ESPERA)).toBeInTheDocument();
    for (const nome of ['Orçamento', 'Evento', 'Adicionais', 'Resumo', 'Visual e PDF']) expect(aba(nome)).toBeInTheDocument();
    fireEvent.click(aba('Resumo'));
    expect(await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA)).toBeInTheDocument();
    expect(screen.getByText('Risoto de limão')).toBeInTheDocument();
  });

  it('os horários são obrigatórios para a proposta: borda vermelha e Proposta travada até preencher', async () => {
    abrir();
    await screen.findByLabelText('Horário de início', {}, ESPERA);
    expect(screen.getByText('Horário de início *')).toBeInTheDocument();
    expect(screen.getByLabelText('Horário de início').closest('label')).toHaveAttribute('data-falta', 'true');
    expect(aba('Evento')).toHaveAttribute('data-alerta', 'true');
    // Mexer no evento libera o Salvar; a proposta continua travada.
    fireEvent.change(screen.getByLabelText('Cerimonial'), { target: { value: 'Marta Eventos' } });
    await waitFor(() => expect(botaoSalvar()).toBeEnabled());
    fireEvent.click(botaoSalvar());
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    expect(janela.getByRole('button', { name: /^Proposta/ })).toBeDisabled();
    expect(janela.getByRole('button', { name: /^Proposta/ })).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    preencherHorarios();
    await waitFor(() => expect(screen.getByLabelText('Horário de início').closest('label')).not.toHaveAttribute('data-falta'));
    expect(aba('Evento')).not.toHaveAttribute('data-alerta');
    await salvarComo('Proposta');
    await waitFor(() => expect(salvarPropostaVisual).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarOrcamento).toHaveBeenCalledTimes(1);
    expect(salvarPropostaVisual.mock.calls[0][0].evento).toMatchObject({ horario: '19:30', horarioFim: '23:30', cerimonial: 'Marta Eventos' });
  });

  it('escolher o modelo começa com os textos de sempre; trocar guarda o que foi escrito', async () => {
    abrir();
    await screen.findByLabelText('Horário de início', {}, ESPERA);
    preencherHorarios();
    fireEvent.click(aba('Visual e PDF'));
    fireEvent.click(await screen.findByRole('radio', { name: 'Modelo 02' }, ESPERA));
    expect(await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA)).toBeInTheDocument();
    const frase = screen.getByLabelText('Frase') as HTMLTextAreaElement;
    expect(frase.value).toBe('Muito mais que comida, são pequenos sonhos em pedaços');
    fireEvent.change(frase, { target: { value: 'Sabor de festa' } });
    fireEvent.click(screen.getByRole('button', { name: /Trocar modelo/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Modelo 03' }));
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    await salvarComo('Proposta');
    await waitFor(() => expect(salvarPropostaVisual).toHaveBeenCalledTimes(1), ESPERA);
    const salvo = salvarPropostaVisual.mock.calls[0][0];
    // O nome que a galeria mostra não é o id: "Modelo 03" é o modelo-02.
    expect(salvo.modelo_id).toBe('modelo-02');
    expect(salvo.textos).toMatchObject({ 'capa.frase': 'Sabor de festa', 'sobreNos.texto': expect.stringMatching(/conheça um pouco mais/) });
  });

  it('o que muda na aba Orçamento já aparece no Resumo', async () => {
    gravada = VISUAL_GRAVADO();
    abrir('resumo');
    const resumo = await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA);
    expect(within(resumo).getByText('Valores para 100 convidados.')).toBeInTheDocument();
    fireEvent.click(aba('Orçamento'));
    fireEvent.click(await screen.findByRole('button', { name: 'Mais 10 convidados' }, ESPERA));
    fireEvent.click(aba('Resumo'));
    const depois = await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA);
    expect(within(depois).getByText('Valores para 110 convidados.')).toBeInTheDocument();
  });

  it('com negócio: o evento vem do negócio e da ficha, e o Salvar devolve o que mudou', async () => {
    orcamento = orcamentoDe({ lead_id: 'n1' });
    abrir();
    expect(await screen.findByLabelText('Horário de início', {}, ESPERA)).toHaveValue('19:00');
    expect(screen.getByLabelText('Horário final')).toHaveValue('23:00');
    expect(screen.getByLabelText('Nome do espaço')).toHaveValue('Salão Jardim');
    expect(screen.getByLabelText('Logradouro')).toHaveValue('Rua A');
    expect(screen.getByLabelText('Cidade')).toHaveValue('Campinas');
    expect(screen.getByLabelText('Sobre as restrições')).toHaveValue('Prima alérgica a camarão');
    expect(screen.getByText('Glúten')).toBeInTheDocument();
    expect(screen.getByText('Coquetel')).toBeInTheDocument();
    // O tipo de evento é a lista do negócio.
    const tipo = screen.getAllByRole('combobox').find((b) => b.textContent?.trim() === 'Casamento')!;
    expect(tipo).toBeTruthy();
    // As restrições do cadastro do cliente ficam ao lado, e dá para trazer.
    const doCliente = screen.getByLabelText('Restrições do cliente');
    expect(doCliente).toHaveTextContent('No cadastro de Ana Souza: Lactose');
    expect(doCliente).toHaveTextContent('Preferências: Gosta de massas');
    fireEvent.click(within(doCliente).getByRole('button', { name: /Trazer para o evento/ }));
    expect(await screen.findByRole('button', { name: 'Remover Lactose' })).toBeInTheDocument();
    // Muda o término e o tipo.
    fireEvent.change(screen.getByLabelText('Horário final'), { target: { value: '23:30' } });
    fireEvent.click(tipo);
    fireEvent.click(await screen.findByRole('option', { name: 'Aniversário' }, ESPERA));
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument());
    await salvarComo('Simulação');
    await waitFor(() => expect(salvarLead).toHaveBeenCalledTimes(1), ESPERA);
    // A ficha só com o que mudou; o negócio com o tipo novo e o mesmo local.
    expect(salvarFicha).toHaveBeenCalledTimes(1);
    expect(salvarFicha.mock.calls[0][0]).toEqual({ lead_id: 'n1', empresa_id: 'emp1', hora_fim: '23:30', restricoes: ['Glúten', 'Lactose'] });
    expect(salvarLead.mock.calls[0][0]).toEqual({
      id: 'n1', empresa_id: 'emp1', cliente_id: 'c0', tipo_evento_id: 't2', tipo_evento_outro: null,
      local_evento: 'Salão Jardim, Rua A, 10, Centro, Campinas/SP',
    });
    // A proposta guarda o evento pronto para mostrar.
    await waitFor(() => expect(salvarPropostaVisual).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarPropostaVisual.mock.calls[0][0].evento).toMatchObject({
      tipoEvento: 'Aniversário', horario: '19:00', horarioFim: '23:30', local: 'Salão Jardim, Rua A, 10, Centro', cidade: 'Campinas', tipoRecepcao: 'Coquetel',
    });
  });

  it('com negócio: as restrições do evento entram no resumo', async () => {
    orcamento = orcamentoDe({ lead_id: 'n1' });
    gravada = VISUAL_GRAVADO();
    abrir('resumo');
    const resumo = await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA);
    expect(within(resumo).getByText('Restrições alimentares')).toBeInTheDocument();
    expect(within(resumo).getByText('Glúten. Prima alérgica a camarão')).toBeInTheDocument();
    expect(within(resumo).getByText('Salão Jardim, Rua A, 10, Centro')).toBeInTheDocument();
  });

  it('sem negócio: a operação do cliente na mesma data aparece e completa o local', async () => {
    operacaoDoEvento.mockResolvedValue(OPERACAO);
    abrir();
    const quadro = await screen.findByRole('complementary', { name: 'Na operação' }, ESPERA);
    expect(operacaoDoEvento).toHaveBeenCalledWith({ leadId: null, clienteId: 'c0', data: '2026-12-12' });
    expect(quadro).toHaveTextContent('Casamento Ana');
    expect(quadro).toHaveTextContent('12/12/2026');
    expect(quadro).toHaveTextContent('120');
    expect(quadro).toHaveTextContent('Noiva quer o bolo às 22h');
    expect(within(quadro).getByRole('link', { name: /Abrir a operação/ })).toHaveAttribute('href', '/operacoes/op1');
    await waitFor(() => expect(screen.getByLabelText('Nome do espaço')).toHaveValue('Chácara Bela Vista'));
    await salvarComo('Simulação');
    await waitFor(() => expect(salvarPropostaVisual).toHaveBeenCalledTimes(1), ESPERA);
    // Sem negócio, nada vai para o CRM: o evento fica na proposta.
    expect(salvarFicha).not.toHaveBeenCalled();
    expect(salvarLead).not.toHaveBeenCalled();
    expect(salvarPropostaVisual.mock.calls[0][0].evento).toMatchObject({ espaco: 'Chácara Bela Vista', local: 'Chácara Bela Vista' });
  });

  it('Baixar PDF: escolhe o canal, gera, baixa e registra no histórico com o total', async () => {
    gravada = VISUAL_GRAVADO();
    abrir('visual');
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }));
    const janela = within(await screen.findByRole('dialog', { name: 'Como a proposta vai para o cliente?' }, ESPERA));
    fireEvent.click(janela.getByRole('button', { name: 'WhatsApp' }));
    await waitFor(() => expect(registrarPropostaEnviada).toHaveBeenCalledTimes(1), ESPERA);
    // Sem nada por salvar, não grava de novo.
    expect(salvarOrcamento).not.toHaveBeenCalled();
    expect(gerarPdfDaProposta).toHaveBeenCalledTimes(1);
    expect(gerarPdfDaProposta.mock.calls[0][0]).toMatchObject({ modelo: expect.objectContaining({ manifesto: expect.objectContaining({ id: 'modelo-01' }) }) });
    expect(baixarArquivo).toHaveBeenCalledWith(pdf, 'Proposta - Ana Souza - Casamento.pdf');
    const total = calcularOrcamento(orcamento, ITENS, []).cascata.preco;
    expect(registrarPropostaEnviada.mock.calls[0][0]).toMatchObject({
      empresaId: 'emp1', leadId: null, clienteId: 'c0', orcamentoId: 'orc-1', canal: 'whatsapp', valor: total, pdf,
      nomeArquivo: 'Proposta - Ana Souza - Casamento.pdf',
      resumo: expect.stringMatching(/^Proposta enviada por WhatsApp: Modelo 02, 100 convidados, R\$/),
    });
  });

  it('Baixar PDF do resumo com mudança: salva antes e registra', async () => {
    gravada = VISUAL_GRAVADO();
    abrir('evento');
    await screen.findByLabelText('Horário de início', {}, ESPERA);
    fireEvent.change(screen.getByLabelText('Horário final'), { target: { value: '23:45' } });
    fireEvent.click(aba('Resumo'));
    fireEvent.click(await screen.findByRole('button', { name: /Baixar PDF/ }, ESPERA));
    fireEvent.click(within(await screen.findByRole('dialog', {}, ESPERA)).getByRole('button', { name: 'Em mãos' }));
    await waitFor(() => expect(registrarPropostaEnviada).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarOrcamento).toHaveBeenCalledTimes(1);
    expect(salvarPropostaVisual.mock.calls[0][0].evento).toMatchObject({ horarioFim: '23:45' });
    expect(gerarPdfDoResumo).toHaveBeenCalledTimes(1);
    expect(baixarArquivo).toHaveBeenCalledWith(pdf, 'Resumo - Ana Souza - Casamento.pdf');
    expect(registrarPropostaEnviada.mock.calls[0][0]).toMatchObject({ canal: 'presencial', resumo: expect.stringMatching(/^Proposta enviada em mãos: resumo do evento/) });
  });

  // Pedido da dona, 19/10/2026: "escolher o modelo de layout que ele vai usar
  // ou se vai usar o resumido". No Visual e PDF, o que vai para o cliente
  // decide o documento dos botões e o texto do histórico.
  it('Visual e PDF com o resumo: mostra o resumo, gera o resumo e o histórico diz resumo do evento', async () => {
    gravada = VISUAL_GRAVADO();
    abrir('visual');
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    const escolha = screen.getByRole('radiogroup', { name: 'O que vai para o cliente' });
    expect(within(escolha).getByRole('radio', { name: 'Proposta com layout' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(escolha).getByRole('radio', { name: 'Resumo do evento' }));
    expect(await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Prévia da proposta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Trocar modelo/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Baixar PDF/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Como a proposta vai para o cliente?' }, ESPERA)).getByRole('button', { name: 'WhatsApp' }));
    await waitFor(() => expect(registrarPropostaEnviada).toHaveBeenCalledTimes(1), ESPERA);
    // A escolha é uma mudança da proposta: salva antes, com o documento.
    expect(salvarPropostaVisual.mock.calls[0][0]).toMatchObject({ documento: 'resumo', modelo_id: 'modelo-01' });
    expect(gerarPdfDoResumo).toHaveBeenCalledTimes(1);
    expect(gerarPdfDaProposta).not.toHaveBeenCalled();
    expect(baixarArquivo).toHaveBeenCalledWith(pdf, 'Resumo - Ana Souza - Casamento.pdf');
    expect(registrarPropostaEnviada.mock.calls[0][0]).toMatchObject({
      canal: 'whatsapp', resumo: expect.stringMatching(/^Proposta enviada por WhatsApp: resumo do evento, 100 convidados, R\$/),
    });
  });

});

// Pedido da dona, 16/10/2026: "opção de visualizar prévia dos PDFs". O Ver o
// PDF gera uma vez e mostra; o Baixar e registrar usa o MESMO arquivo e só
// registra depois do canal; fechar não registra nada.
describe('a prévia do PDF', { timeout: 60_000 }, () => {
  // Duas folhas, como o jsPDF escreve.
  const pdfDaPrevia = new Blob(['%PDF-1.3\n1 0 obj <</Type /Pages>>\n2 0 obj <</Type /Page>>\n3 0 obj <</Type /Page>>'], { type: 'application/pdf' });
  const criarEndereco = vi.fn((_b: Blob) => 'blob:previa-1');
  const soltarEndereco = vi.fn((_u: string) => {});
  beforeEach(() => {
    [salvarPropostaVisual, salvarOrcamento, gerarPdfDaProposta, gerarPdfDoResumo, baixarArquivo, registrarPropostaEnviada, criarEndereco, soltarEndereco]
      .forEach((f) => f.mockClear());
    operacaoDoEvento.mockResolvedValue(null);
    gerarPdfDaProposta.mockResolvedValueOnce(pdfDaPrevia);
    Object.assign(URL, { createObjectURL: criarEndereco, revokeObjectURL: soltarEndereco });
    gravada = VISUAL_GRAVADO();
    orcamento = orcamentoDe();
  });

  it('Ver o PDF mostra a janela; Baixar e registrar reaproveita o arquivo e registra depois do canal', async () => {
    abrir('visual');
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Ver o PDF/ }));
    const janela = within(await screen.findByRole('dialog', { name: 'Prévia da proposta' }, ESPERA));
    expect(gerarPdfDaProposta).toHaveBeenCalledTimes(1);
    expect(criarEndereco).toHaveBeenCalledWith(pdfDaPrevia);
    expect(janela.getByLabelText('Prévia do PDF')).toHaveAttribute('data', 'blob:previa-1');
    expect(await janela.findByText(/Proposta - Ana Souza - Casamento\.pdf · 2 páginas · 1 KB/)).toBeInTheDocument();
    // A prévia não baixa, não salva e não registra.
    expect(baixarArquivo).not.toHaveBeenCalled();
    expect(salvarOrcamento).not.toHaveBeenCalled();
    expect(registrarPropostaEnviada).not.toHaveBeenCalled();

    fireEvent.click(janela.getByRole('button', { name: 'Baixar e registrar' }));
    const canal = within(await screen.findByRole('dialog', { name: 'Como a proposta vai para o cliente?' }, ESPERA));
    expect(soltarEndereco).toHaveBeenCalledWith('blob:previa-1');
    expect(registrarPropostaEnviada).not.toHaveBeenCalled();
    fireEvent.click(canal.getByRole('button', { name: 'E-mail' }));
    await waitFor(() => expect(registrarPropostaEnviada).toHaveBeenCalledTimes(1), ESPERA);
    // O mesmo arquivo: não gerou de novo.
    expect(gerarPdfDaProposta).toHaveBeenCalledTimes(1);
    expect(baixarArquivo).toHaveBeenCalledWith(pdfDaPrevia, 'Proposta - Ana Souza - Casamento.pdf');
    expect(registrarPropostaEnviada.mock.calls[0][0]).toMatchObject({ canal: 'email', pdf: pdfDaPrevia, orcamentoId: 'orc-1' });
    expect(salvarOrcamento).not.toHaveBeenCalled();
  });

  // Pedido da dona, 19/10/2026: o Ver o PDF do Visual segue o que vai para o cliente.
  it('o resumo gravado abre no Visual com o resumo; voltar à proposta com layout gera o modelo', async () => {
    gravada = VISUAL_GRAVADO({ documento: 'resumo' });
    abrir('visual');
    const escolha = await screen.findByRole('radiogroup', { name: 'O que vai para o cliente' }, ESPERA);
    expect(within(escolha).getByRole('radio', { name: 'Resumo do evento' })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver o PDF/ }));
    await waitFor(() => expect(gerarPdfDoResumo).toHaveBeenCalledTimes(1), ESPERA);
    expect(gerarPdfDaProposta).not.toHaveBeenCalled();
    const janela = within(await screen.findByRole('dialog', { name: 'Prévia do resumo' }, ESPERA));
    fireEvent.click(janela.getAllByRole('button', { name: 'Fechar' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);

    // De volta à proposta com layout: o modelo que estava guardado.
    fireEvent.click(within(escolha).getByRole('radio', { name: 'Proposta com layout' }));
    expect(await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver o PDF/ }));
    await waitFor(() => expect(gerarPdfDaProposta).toHaveBeenCalledTimes(1), ESPERA);
    expect(gerarPdfDaProposta.mock.calls[0][0]).toMatchObject({ modelo: expect.objectContaining({ manifesto: expect.objectContaining({ id: 'modelo-01' }) }) });
    expect(registrarPropostaEnviada).not.toHaveBeenCalled();
  });

  it('fechar a prévia (ou o canal) não registra nada', async () => {
    abrir('visual');
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    fireEvent.click(screen.getByRole('button', { name: /Ver o PDF/ }));
    const janela = within(await screen.findByRole('dialog', { name: 'Prévia da proposta' }, ESPERA));
    // O Fechar do rodapé (o X do canto também se chama Fechar).
    fireEvent.click(janela.getAllByRole('button', { name: 'Fechar' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(soltarEndereco).toHaveBeenCalledWith('blob:previa-1');
    // De novo, agora até o canal, e fecha no Esc.
    fireEvent.click(screen.getByRole('button', { name: /Ver o PDF/ }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Prévia da proposta' }, ESPERA)).getByRole('button', { name: 'Baixar e registrar' }));
    await screen.findByRole('dialog', { name: 'Como a proposta vai para o cliente?' }, ESPERA);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);
    expect(gerarPdfDaProposta).toHaveBeenCalledTimes(2);
    expect(baixarArquivo).not.toHaveBeenCalled();
    expect(registrarPropostaEnviada).not.toHaveBeenCalled();
    expect(salvarOrcamento).not.toHaveBeenCalled();
  });

  it('resumo com mudança: a prévia não salva; o Baixar e registrar salva antes e usa o mesmo arquivo', async () => {
    abrir('evento');
    await screen.findByLabelText('Horário de início', {}, ESPERA);
    fireEvent.change(screen.getByLabelText('Horário final'), { target: { value: '23:45' } });
    fireEvent.click(aba('Resumo'));
    fireEvent.click(await screen.findByRole('button', { name: /Ver o PDF/ }, ESPERA));
    const janela = within(await screen.findByRole('dialog', { name: 'Prévia do resumo' }, ESPERA));
    expect(gerarPdfDoResumo).toHaveBeenCalledTimes(1);
    expect(salvarOrcamento).not.toHaveBeenCalled();
    fireEvent.click(janela.getByRole('button', { name: 'Baixar e registrar' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Como a proposta vai para o cliente?' }, ESPERA)).getByRole('button', { name: 'Em mãos' }));
    await waitFor(() => expect(registrarPropostaEnviada).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarOrcamento).toHaveBeenCalledTimes(1);
    expect(gerarPdfDoResumo).toHaveBeenCalledTimes(1);
    expect(baixarArquivo).toHaveBeenCalledWith(pdf, 'Resumo - Ana Souza - Casamento.pdf');
  });

  it('sem os horários, o Ver o PDF fica travado como o Baixar', async () => {
    gravada = VISUAL_GRAVADO({ evento: {} });
    abrir('visual');
    await screen.findByRole('region', { name: 'Prévia da proposta' }, ESPERA);
    const ver = screen.getByRole('button', { name: /Ver o PDF/ });
    expect(ver).toBeDisabled();
    expect(ver).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(screen.getByRole('button', { name: /Baixar PDF/ })).toBeDisabled();
  });
});

describe('a impressão da proposta', { timeout: 60_000 }, () => {
  it('mostra só as páginas do modelo, com o nome do PDF, e abre a impressão', async () => {
    gravada = VISUAL_GRAVADO();
    orcamento = orcamentoDe();
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {});
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/produtos/precificacao/orc-1/proposta/imprimir?doc=proposta']}>
          <Routes>
            <Route path="/produtos/precificacao/:id/proposta/imprimir" element={<PropostaImpressaoPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(imprimir).toHaveBeenCalled(), ESPERA);
    expect(document.title).toBe('Proposta - Ana Souza - Casamento');
    expect(container.querySelectorAll('.pagina-impressa').length).toBeGreaterThan(2);
    expect(container.textContent).toContain('Risoto de limão');
    imprimir.mockRestore();
  }, 30_000);
});
