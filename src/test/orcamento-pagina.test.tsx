// A tela do orçamento (Precificação, refeita em 14/10/2026): para quem
// (negócio ou cliente), simulação ou proposta, os pratos marcados de uma vez,
// o preço na hora e o Salvar que registra no histórico com o PDF.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HeaderActionsProvider, useHeaderActions } from '@/contexts/HeaderActionsContext';
import type { Receita } from '@/lib/produtos';

// O nome do buffet no cadastro (a única leitura direta do banco que sobra).
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {},
  cal: () => ({}),
  db: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { nome: 'Buffet Sabor' }, error: null }) }) }) }),
  }),
}));

// As abas da proposta (16/10/2026): o visual, o negócio, o cliente e a operação.
const salvarPropostaVisual = vi.fn(async (..._a: unknown[]) => {});
vi.mock('@/lib/proposta-store', async (original) => ({
  ...(await original<typeof import('@/lib/proposta-store')>()),
  buscarPropostaVisual: vi.fn(async () => null),
  salvarPropostaVisual: (...a: unknown[]) => salvarPropostaVisual(...a),
  buscarPerfilDoBuffet: vi.fn(async () => null),
  enderecosDasFotos: vi.fn(async () => ({})),
  listarAdicionais: vi.fn(async () => []),
}));
const salvarFicha = vi.fn(async (..._a: unknown[]) => {});
const salvarLead = vi.fn(async (..._a: unknown[]) => 'n1');
vi.mock('@/lib/crm-store', async (original) => ({
  ...(await original<typeof import('@/lib/crm-store')>()),
  salvarFicha: (...a: unknown[]) => salvarFicha(...a),
  salvarLead: (...a: unknown[]) => salvarLead(...a),
}));
// O negócio "Casamento" já tem os horários na ficha: a proposta pode ser salva.
vi.mock('@/lib/evento-do-orcamento', async (original) => ({
  ...(await original<typeof import('@/lib/evento-do-orcamento')>()),
  carregarNegocio: vi.fn(async (id: string) => ({
    lead: { id, empresa_id: 'emp1', cliente_id: 'c0', codigo: 12, titulo: 'Casamento', tipo_evento_id: 't1', tipo_evento_outro: null, local_evento: 'Salão Jardim' },
    ficha: { lead_id: id, hora_inicio: '19:00:00', hora_fim: '23:00:00', tipo_servico: ['Coquetel'], restricoes: [], bebidas: [] },
  })),
  carregarClienteDoEvento: vi.fn(async () => null),
  tiposDeEvento: vi.fn(async () => [{ id: 't1', nome: 'Casamento' }]),
  operacaoDoEvento: vi.fn(async () => null),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'ana@buffet.com', user_metadata: {} } }) }));

const RECEITAS: Receita[] = [{
  id: 'risoto', empresa_id: null, nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 100,
  fator_correcao: 1, rendimento: 1000, custo_medio: 20, custo_em: null, ficha_estimada: false, observacoes: null,
  ativo: true, criado_em: '', atualizado_em: '',
}, {
  id: 'paoq', empresa_id: null, nome: 'Pão de queijo', categoria: 'Salgados quentes', medida: 'un', porcao: 2,
  fator_correcao: 1, rendimento: 1, custo_medio: null, custo_em: null, ficha_estimada: false, observacoes: null,
  ativo: true, criado_em: '', atualizado_em: '',
}];
const SEM_ITENS: never[] = [];
const PRECOS = { produtos: [], porProduto: new Map(), regiao: null, carregando: false };

vi.mock('@/hooks/use-produtos', () => ({
  useProdutosEscopo: () => ({ isAdmin: false, empresaId: 'emp1', podeEditar: true, pronto: true, carregando: false, erro: null }),
  useReceitas: () => ({ data: RECEITAS }),
  useItensDasFichas: () => ({ data: SEM_ITENS }),
  usePrecosDeReferencia: () => PRECOS,
}));

const salvarOrcamento = vi.fn(async (..._a: unknown[]) => 'orc-1');
const registrarOrcamentoNoHistorico = vi.fn(async (..._a: unknown[]) => 'negocio' as const);
type CardapioDoTeste = { id: string; empresa_id: string; nome: string; ordem: number; criado_em: string; atualizado_em: string; itens: Record<string, unknown>[]; layout?: string | null };
let cardapiosDoBuffet: CardapioDoTeste[] = [];
const salvarCardapioPronto = vi.fn(async (...a: unknown[]) => {
  const c = a[1] as { id?: string | null; nome: string; itens: Record<string, unknown>[] };
  const salvo = { id: c.id || `c${cardapiosDoBuffet.length + 10}`, empresa_id: 'emp1', nome: c.nome, ordem: 0, criado_em: '', atualizado_em: '', itens: c.itens };
  cardapiosDoBuffet = [...cardapiosDoBuffet.filter((x) => x.id !== salvo.id), salvo];
  return salvo;
});
// Os avisos (toast) espiados: o do prato sem custo é conferido.
vi.mock('sonner', async (original) => ({
  ...(await original<typeof import('sonner')>()),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn(), dismiss: vi.fn(), loading: vi.fn() }),
}));
vi.mock('@/lib/precificacao-store', () => ({
  buscarOrcamento: vi.fn(async () => null),
  percentuaisDoFinanceiro: vi.fn(async () => ({ margem: null, imposto: null })),
  negociosParaOrcar: vi.fn(async () => [
    { id: 'n1', codigo: 12, titulo: 'Casamento', cliente_id: 'c0', cliente: 'Ana', data_desejada: '2026-12-12', convidados: 150, etapa: 'proposta' },
  ]),
  clientesParaOrcar: vi.fn(async () => [
    { id: 'c0', codigo: 3, nome: 'Ana', telefone: null },
    { id: 'c1', codigo: 4, nome: 'Bruno Lima', telefone: '+5511984047781' },
  ]),
  equipeDoBuffet: vi.fn(async () => [
    { id: 'p1', nome: 'Rita Souza', funcoes: ['Garçom'], diaria: 200, ativo: true },
    { id: 'p2', nome: 'Zé Lima', funcoes: ['Copeiro'], diaria: 150, ativo: true },
    // Inativo e quem só faz parecido (Cozinheiro não é Copeiro) ficam de fora.
    { id: 'p3', nome: 'Lia Inativa', funcoes: ['Copeiro'], diaria: 150, ativo: false },
    { id: 'p4', nome: 'Caio Cozinha', funcoes: ['Cozinheiro', 'Garçom'], diaria: 300, diaria_por_funcao: { Cozinheiro: 300, Garçom: 200 }, ativo: true },
  ]),
  despesaFixaDoFinanceiro: vi.fn(async () => null),
  codigoDoOrcamento: vi.fn(async () => 7),
  listarEquipePadrao: vi.fn(async () => []),
  // Padrões do orçamento do buffet: bebida a R$ 4 e comissão de 3% (16/10/2026).
  buscarPadraoDoOrcamento: vi.fn(async () => ({ verba_bebida: 4, comissao_pct: 3 })),
  salvarPadraoDoOrcamento: vi.fn(async () => {}),
  salvarEquipePadrao: vi.fn(async () => {}),
  salvarOrcamento: (...a: unknown[]) => salvarOrcamento(...a),
  registrarOrcamentoNoHistorico: (...a: unknown[]) => registrarOrcamentoNoHistorico(...a),
  // Os cardápios prontos do buffet (19/10/2026): a lista lê `cardapiosDoBuffet`
  // e o salvo entra nela, como no banco.
  listarCardapiosProntos: vi.fn(async () => [...cardapiosDoBuffet]),
  salvarCardapioPronto: (...a: unknown[]) => salvarCardapioPronto(...a),
}));
vi.mock('@/lib/orcamento-pdf', () => ({
  gerarPdfDoOrcamento: vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' })),
  nomeDoArquivo: () => 'simulacao-teste-v1.pdf',
}));

// As janelas do CRM no lugar das de verdade: só o que importa aqui é o
// orçamento escolher o que foi criado.
vi.mock('@/components/crm/ClienteForm', () => ({
  default: ({ aberto, nomeInicial, onSalvo }: { aberto: boolean; nomeInicial?: string; onSalvo?: (c: { id: string; nome: string }) => void }) =>
    (aberto ? <button type="button" onClick={() => onSalvo?.({ id: 'c9', nome: nomeInicial || 'Novo' })}>gravar cliente {nomeInicial}</button> : null),
}));
vi.mock('@/components/crm/EquipeForm', () => ({
  default: ({ aberto, funcaoInicial, onSalvo, onFechar }: { aberto: boolean; funcaoInicial?: string; onFechar: () => void; onSalvo?: (p: { id: string; funcoes: string[]; diaria: number | null; ativo: boolean }) => void }) =>
    (aberto ? <button type="button" onClick={() => { onSalvo?.({ id: 'p9', funcoes: [funcaoInicial ?? ''], diaria: 170, ativo: true }); onFechar(); }}>gravar pessoa como {funcaoInicial}</button> : null),
}));
vi.mock('@/components/crm/LeadForm', () => ({
  default: ({ aberto, clienteInicial, onSalvo }: { aberto: boolean; clienteInicial?: string | null; onSalvo?: (l: { id: string; cliente_id: string }) => void }) =>
    (aberto ? <button type="button" onClick={() => onSalvo?.({ id: 'n1', cliente_id: clienteInicial ?? 'c0' })}>gravar negócio de {clienteInicial}</button> : null),
}));

const { default: OrcamentoPage } = await import('@/pages/produtos/OrcamentoPage');

/** O texto da opção com o espaço fino do R$ trocado por espaço comum. */
const textoSimples = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, ' ');

function Cabecalho() {
  return <div data-testid="cabecalho">{useHeaderActions()}</div>;
}

/** O endereço de agora, para ver os parâmetros saírem depois de usados. */
function Endereco() {
  return <div data-testid="endereco">{useLocation().search}</div>;
}

function abrir(endereco = '/produtos/precificacao/novo') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <HeaderActionsProvider>
        <MemoryRouter initialEntries={[endereco]}>
          <Cabecalho />
          <Endereco />
          <Routes>
            <Route path="/produtos/precificacao/:id" element={<OrcamentoPage />} />
          </Routes>
        </MemoryRouter>
      </HeaderActionsProvider>
    </QueryClientProvider>,
  );
}

const ESPERA = { timeout: 8000 };
const listaCom = (texto: string) => {
  const achada = screen.getAllByRole('combobox').find((b) => b.textContent?.trim() === texto);
  if (!achada) throw new Error(`Lista com "${texto}" não encontrada`);
  return achada;
};
const salvar = () => fireEvent.click(within(screen.getByTestId('cabecalho')).getByRole('button', { name: 'Salvar' }));
// Desde 15/10/2026 o tipo só se escolhe no Salvar: a janela pergunta.
const salvarComo = async (tipo: 'Simulação' | 'Proposta') => {
  salvar();
  const janela = within(await screen.findByRole('dialog', {}, ESPERA));
  fireEvent.click(janela.getByRole('button', { name: new RegExp(`^${tipo}`) }));
};

// 60 s: cada clique leva uns 2 s no jsdom, e com a máquina ocupada os 20 s não bastavam.
describe('tela do orçamento', { timeout: 60_000 }, () => {
  beforeEach(() => { salvarOrcamento.mockClear(); registrarOrcamentoNoHistorico.mockClear(); salvarPropostaVisual.mockClear(); salvarFicha.mockClear(); salvarLead.mockClear(); });

  it('negócio, pratos marcados, proposta: salva e registra no histórico do negócio com o PDF', async () => {
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);

    // O negócio puxa o cliente, o nome, os convidados e a data.
    fireEvent.click(listaCom('Escolha o negócio'));
    fireEvent.click(await screen.findByRole('option', { name: /Casamento/ }));
    // O cliente veio do negócio: o campo mostra o nome e o código (sem a bolinha desde 15/10/2026).
    expect(screen.getAllByRole('combobox').some((b) => b.textContent === 'Ana#3')).toBe(true);
    expect(screen.getByPlaceholderText('Casamento Ana e Pedro')).toHaveValue('Casamento · Ana');
    expect(screen.getByLabelText('Convidados')).toHaveValue('150');
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 50));

    // Os pratos: marca na janela e adiciona.
    fireEvent.click(screen.getByRole('button', { name: /Escolher os pratos/ }));
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    // Os serviços em cima, cada um com quantos pratos tem (15/10/2026).
    expect(janela.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Almoço/Jantar1', 'Coffee break1']);
    expect(janela.queryByRole('button', { name: /^Salgados quentes/ })).not.toBeInTheDocument();
    // A busca que não acha no serviço aberto aponta onde achou.
    fireEvent.change(janela.getByLabelText('Buscar categoria ou prato'), { target: { value: 'pao' } });
    fireEvent.click(janela.getByRole('button', { name: 'Coffee break (1)' }));
    expect(janela.getByRole('button', { name: /Pão de queijo/ })).toBeInTheDocument();
    fireEvent.change(janela.getByLabelText('Buscar categoria ou prato'), { target: { value: '' } });
    fireEvent.click(janela.getByRole('tab', { name: /Almoço\/Jantar/ }));
    // As categorias vêm fechadas: o prato aparece ao abrir a dele.
    expect(janela.queryByRole('button', { name: /Risoto de limão/ })).not.toBeInTheDocument();
    fireEvent.click(janela.getByRole('button', { name: /^Risotos/ }));
    fireEvent.click(janela.getByRole('button', { name: /Risoto de limão/ }));
    fireEvent.click(janela.getByRole('button', { name: 'Adicionar prato' }));
    expect(await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA)).toHaveValue('100');

    // 150 x 100 g x R$ 0,02/g = R$ 300 de comida. A equipe da planilha para 150: 27 pessoas.
    expect(screen.getAllByText(/R\$\s300,00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/27 pessoas/)).toBeInTheDocument();
    // O garçom vem com a diária da equipe do buffet (R$ 200), não a da planilha (R$ 160): 15 x 200.
    expect(screen.getAllByText((_t, el) => el?.textContent === 'R$ 3.000,00' || el?.textContent === 'R$ 3.000,00').length).toBeGreaterThan(0);

    expect(screen.queryByRole('radio', { name: 'Proposta' })).not.toBeInTheDocument();
    await salvarComo('Proposta');
    await waitFor(() => expect(registrarOrcamentoNoHistorico).toHaveBeenCalledTimes(1), ESPERA);
    const [orcamento, itens, equipe] = salvarOrcamento.mock.calls[0] as [Record<string, unknown>, unknown[], unknown[]];
    expect(orcamento).toMatchObject({
      nome: 'Casamento · Ana', lead_id: 'n1', cliente_id: 'c0', tipo: 'proposta', convidados: 150, data_evento: '2026-12-12', empresa_id: 'emp1',
    });
    expect(itens).toEqual([expect.objectContaining({ receita_id: 'risoto', porcao: 100, custo_unidade: 0.02 })]);
    expect(equipe.length).toBe(11);
    expect(registrarOrcamentoNoHistorico.mock.calls[0][0]).toMatchObject({
      empresaId: 'emp1', leadId: 'n1', orcamentoId: 'orc-1', tipo: 'proposta', nomeArquivo: 'simulacao-teste-v1.pdf',
    });
    // A proposta do orçamento novo é gravada no mesmo Salvar, já com o id
    // dele, com o evento do negócio. O negócio não mudou: nada volta para ele.
    await waitFor(() => expect(salvarPropostaVisual).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarPropostaVisual.mock.calls[0][0]).toMatchObject({
      orcamento_id: 'orc-1', evento: expect.objectContaining({ horario: '19:00', horarioFim: '23:00', tipoEvento: 'Casamento', espaco: 'Salão Jardim' }),
    });
    expect(salvarFicha).not.toHaveBeenCalled();
    expect(salvarLead).not.toHaveBeenCalled();
  });

  // Mais tempo: este passa pela busca, pelas duas colunas de profissional e pelo cadastro novo.
  it('só o cliente: o histórico vai para o cliente', { timeout: 60_000 }, async () => {
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    fireEvent.click(listaCom('Escolha o cliente'));
    // O número acha o cliente digitado de qualquer jeito (15/10/2026).
    fireEvent.change(await screen.findByPlaceholderText('Buscar por nome, telefone ou código'), { target: { value: '11 98404 7781' } });
    await waitFor(() => expect(screen.queryByRole('option', { name: /^Ana/ })).not.toBeInTheDocument());
    fireEvent.click(await screen.findByRole('option', { name: /Bruno Lima/ }));
    expect(screen.getByPlaceholderText('Casamento Ana e Pedro')).toHaveValue('Bruno Lima');
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 50));

    // A coluna do profissional: vazia até escolher; quem faz a função vem primeiro.
    fireEvent.click(screen.getAllByRole('button').find((b) => b.hasAttribute('aria-expanded') && /^Equipe/.test(b.textContent ?? ''))!);
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular profissional a Copeiro' }, ESPERA));
    const fazem = await screen.findByRole('group', { name: 'Fazem Copeiro' }, ESPERA);
    // Só quem está ativo e tem a função na aba Equipe.
    expect(within(fazem).getAllByRole('option').map(textoSimples)).toEqual(['Zé LimaR$ 150,00']);
    fireEvent.click(within(fazem).getByRole('option', { name: /Zé Lima/ }));
    expect(await screen.findByRole('button', { name: 'Profissionais de Copeiro: Zé Lima' })).toBeInTheDocument();

    // No Garçom, o valor é o que cada um cobra COMO garçom.
    fireEvent.click(screen.getByRole('button', { name: 'Profissionais de Copeiro: Zé Lima' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Fazem Copeiro' })).not.toBeInTheDocument(), ESPERA);
    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(screen.getByRole('button', { name: 'Vincular profissional a Garçom' }));
    const garcons = await screen.findByRole('group', { name: 'Fazem Garçom' }, ESPERA);
    expect(within(garcons).getAllByRole('option').map(textoSimples)).toEqual(['Rita SouzaR$ 200,00', 'Caio CozinhaR$ 200,00']);

    // "Novo na equipe" abre o cadastro já com a função, e quem nasce entra nela.
    fireEvent.click(screen.getByRole('button', { name: 'Novo na equipe como Garçom' }));
    fireEvent.click(await screen.findByRole('button', { name: 'gravar pessoa como Garçom' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'gravar pessoa como Garçom' })).not.toBeInTheDocument());

    await salvarComo('Simulação');
    await waitFor(() => expect(registrarOrcamentoNoHistorico).toHaveBeenCalledTimes(1), ESPERA);
    expect(registrarOrcamentoNoHistorico.mock.calls[0][0]).toMatchObject({ leadId: null, clienteId: 'c1', tipo: 'simulacao' });
    const equipe = salvarOrcamento.mock.calls[0][2] as { funcao: string; pessoas?: string[] }[];
    expect(equipe.find((f) => f.funcao === 'Copeiro')?.pessoas).toEqual(['p2']);
    expect(equipe.find((f) => f.funcao === 'Garçom')?.pessoas).toEqual(['p9']);
  });

  it('tirar uma função da equipe pede confirmação', async () => {
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    fireEvent.click(screen.getAllByRole('button').find((b) => b.hasAttribute('aria-expanded') && /^Equipe/.test(b.textContent ?? ''))!);
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar Copeiro' }, ESPERA));
    expect(await screen.findByText('Tirar Copeiro da equipe?', {}, ESPERA)).toBeInTheDocument();
    // Cancelar deixa a função onde estava.
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText('Tirar Copeiro da equipe?')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByRole('button', { name: 'Tirar Copeiro' })).toBeInTheDocument();
    // Confirmar tira.
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Copeiro' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tirar' }, ESPERA));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tirar Copeiro' })).not.toBeInTheDocument(), ESPERA);
  });

  it('sem cliente nem negócio não grava nem registra', async () => {
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    fireEvent.change(screen.getByPlaceholderText('Casamento Ana e Pedro'), { target: { value: 'Teste' } });
    // Desde 16/10/2026 o Salvar fica travado enquanto falta o obrigatório, e
    // o title diz o que falta.
    const botao = within(screen.getByTestId('cabecalho')).getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute('title', expect.stringMatching(/borda vermelha.*cliente ou o negócio/));
    salvar();
    // O Ctrl+S também não grava.
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await new Promise((r) => setTimeout(r, 50));
    // Faltando o cliente, nem pergunta o tipo.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(salvarOrcamento).not.toHaveBeenCalled();
    expect(registrarOrcamentoNoHistorico).not.toHaveBeenCalled();
  });

  it('Novo cliente e Novo negócio abrem as janelas do CRM e o criado já entra escolhido', async () => {
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    fireEvent.click(listaCom('Escolha o cliente'));
    fireEvent.change(await screen.findByPlaceholderText('Buscar por nome, telefone ou código'), { target: { value: 'Carla' } });
    fireEvent.click(await screen.findByRole('button', { name: /Novo cliente/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'gravar cliente Carla' }, ESPERA));
    expect(screen.getByPlaceholderText('Casamento Ana e Pedro')).toHaveValue('Carla');
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 50));

    fireEvent.click(screen.getAllByRole('combobox').find((b) => b.textContent?.includes('negócio'))!);
    fireEvent.click(await screen.findByRole('button', { name: /Novo negócio para este cliente/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'gravar negócio de c9' }, ESPERA));
    // O negócio criado entra escolhido, com os convidados dele.
    await waitFor(() => expect(screen.getByLabelText('Convidados')).toHaveValue('150'), ESPERA);
  });
});

// As abas (16/10/2026): o "Montar a proposta" saiu do cabeçalho; a proposta
// mora nas abas do próprio orçamento, e o endereço guarda a aba aberta.
describe('orçamento com as abas da proposta', { timeout: 60_000 }, () => {
  it('as cinco abas, sem o Montar a proposta; o ?aba= abre direto na aba', async () => {
    const { orcamentoNovo } = await import('@/lib/precificacao');
    const store = await import('@/lib/precificacao-store');
    vi.mocked(store.buscarOrcamento).mockResolvedValueOnce({
      orcamento: { ...orcamentoNovo({ empresaId: 'emp1' }), id: 'orc-9', nome: 'Casamento', cliente_id: 'c0', convidados: 100 },
      itens: [], equipe: [],
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <HeaderActionsProvider>
          <MemoryRouter initialEntries={['/produtos/precificacao/orc-9?aba=evento']}>
            <Cabecalho />
            <Routes>
              <Route path="/produtos/precificacao/:id" element={<OrcamentoPage />} />
            </Routes>
          </MemoryRouter>
        </HeaderActionsProvider>
      </QueryClientProvider>,
    );
    // Abre na aba Evento, com os horários de borda vermelha (o cliente sem negócio não tem).
    expect(await screen.findByLabelText('Horário de início', {}, ESPERA)).toBeInTheDocument();
    for (const nome of ['Orçamento', 'Evento', 'Adicionais', 'Resumo', 'Visual e PDF']) {
      expect(screen.getByRole('button', { name: nome })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Evento' })).toHaveAttribute('data-alerta', 'true');
    expect(within(screen.getByTestId('cabecalho')).queryByRole('button', { name: /Montar a proposta/ })).not.toBeInTheDocument();
    // A aba Orçamento volta ao de sempre.
    fireEvent.click(screen.getByRole('button', { name: 'Orçamento' }));
    expect(await screen.findByText('Para quem', {}, ESPERA)).toBeInTheDocument();
  });

  it('o endereço antigo da proposta leva à aba Visual e PDF', async () => {
    const { default: PropostaPage } = await import('@/pages/produtos/PropostaPage');
    const { useLocation } = await import('react-router-dom');
    function Onde() {
      const l = useLocation();
      return <p>em {l.pathname}{l.search}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/produtos/precificacao/orc-9/proposta']}>
        <Routes>
          <Route path="/produtos/precificacao/:id/proposta" element={<PropostaPage />} />
          <Route path="/produtos/precificacao/:id" element={<Onde />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('em /produtos/precificacao/orc-9?aba=visual')).toBeInTheDocument();
  });
});

// Pedido da dona, 16/10/2026: o "Novo orçamento" da operação abre esta tela já
// com o negócio, o cliente, os convidados, a data e o nome do evento.
describe('orçamento novo aberto pela operação', { timeout: 60_000 }, () => {
  beforeEach(() => { salvarOrcamento.mockClear(); registrarOrcamentoNoHistorico.mockClear(); });

  it('o negócio entra como escolhido à mão e os números da operação valem', async () => {
    abrir('/produtos/precificacao/novo?lead=n1&cliente=c0&convidados=180&data=2026-11-20&nome=Festa%20da%20Ana');
    await screen.findByText('Para quem', {}, ESPERA);
    // O cliente veio do negócio; nome, convidados e data são os da operação.
    await waitFor(() => expect(screen.getByLabelText('Convidados')).toHaveValue('180'), ESPERA);
    expect(screen.getAllByRole('combobox').some((b) => b.textContent === 'Ana#3')).toBe(true);
    expect(screen.getAllByRole('combobox').some((b) => /^Casamento/.test(b.textContent ?? ''))).toBe(true);
    expect(screen.getByPlaceholderText('Casamento Ana e Pedro')).toHaveValue('Festa da Ana');
    expect(screen.getByLabelText('Data do evento')).toHaveValue('2026-11-20');
    // Usados, os parâmetros saem do endereço.
    await waitFor(() => expect(screen.getByTestId('endereco')).toHaveTextContent(/^$/));

    fireEvent.click(screen.getByRole('button', { name: /Escolher os pratos/ }));
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    fireEvent.click(janela.getByRole('button', { name: /^Risotos/ }));
    fireEvent.click(janela.getByRole('button', { name: /Risoto de limão/ }));
    fireEvent.click(janela.getByRole('button', { name: 'Adicionar prato' }));
    await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA);
    await salvarComo('Simulação');
    await waitFor(() => expect(salvarOrcamento).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarOrcamento.mock.calls[0][0]).toMatchObject({
      lead_id: 'n1', cliente_id: 'c0', convidados: 180, data_evento: '2026-11-20', nome: 'Festa da Ana', tipo: 'simulacao',
    });
  });

  it('sem negócio: o cliente da operação e o nome dele quando a operação não manda nome', async () => {
    abrir('/produtos/precificacao/novo?cliente=c1&convidados=60');
    await screen.findByText('Para quem', {}, ESPERA);
    await waitFor(() => expect(screen.getByLabelText('Convidados')).toHaveValue('60'), ESPERA);
    expect(screen.getAllByRole('combobox').some((b) => b.textContent === 'Bruno Lima#4')).toBe(true);
    expect(screen.getByPlaceholderText('Casamento Ana e Pedro')).toHaveValue('Bruno Lima');
    expect(screen.getByLabelText('Data do evento')).toHaveValue('');
  });
});

// Pedido da dona, 19/10/2026: os cardápios prontos do buffet ("premium",
// "pro"), num dropdown no título do bloco Cardápio. O cardápio não guarda
// custo: usado, cada prato vem com o custo de hoje.
describe('cardápio pronto no orçamento', { timeout: 60_000 }, () => {
  const RISOTO = { receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 120, fator_correcao: 1 };
  const PAO = { receita_id: 'paoq', nome: 'Pão de queijo', categoria: 'Salgados quentes', medida: 'un', porcao: 2, fator_correcao: 1 };
  const cardapio = (id: string, nome: string, itens: Record<string, unknown>[]) =>
    ({ id, empresa_id: 'emp1', nome, ordem: 0, criado_em: '', atualizado_em: '', itens });
  const abrirMenu = async () => {
    fireEvent.click(await screen.findByRole('combobox', { name: /^Cardápio pronto/ }, ESPERA));
    return screen.findByPlaceholderText('Buscar cardápio', {}, ESPERA);
  };
  const escolher = async (nome: RegExp) => {
    await abrirMenu();
    fireEvent.click(await screen.findByRole('option', { name: nome }, ESPERA));
  };

  beforeEach(async () => {
    salvarCardapioPronto.mockClear();
    const { toast } = await import('sonner');
    vi.mocked(toast.warning).mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it('no orçamento vazio, o cardápio entra direto com o custo de hoje; a receita que saiu vem sem custo', async () => {
    cardapiosDoBuffet = [cardapio('c1', 'Premium', [RISOTO, { ...RISOTO, receita_id: 'sumiu', nome: 'Bobó de camarão', categoria: 'Pratos quentes', porcao: 80 }])];
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    await escolher(/Premium.*2 pratos/);
    expect(await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA)).toHaveValue('120');
    expect(screen.getByLabelText('Porção de Bobó de camarão')).toHaveValue('80');
    // 120 g x 1,1 (produção a mais) x R$ 0,02/g = R$ 2,64 por convidado, pelo custo de hoje da receita.
    expect(screen.getAllByText(/R\$\s2,64/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Produção a mais')).toHaveValue('10');
    // A conferência por bloco mostra o preço que o CMV e a equipe sugerem sozinhos.
    expect(screen.getAllByText('Conferência por bloco').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/preço por este bloco/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('sem custo').length).toBe(1);
    const { toast } = await import('sonner');
    expect(toast.warning).toHaveBeenCalledWith('1 prato sem custo: a receita saiu da lista');
    // O dropdown mostra o cardápio em uso.
    expect(screen.getByRole('combobox', { name: 'Cardápio pronto: Premium' })).toBeInTheDocument();
  });

  it('com pratos, pergunta: juntar põe só os que faltam; trocar troca todos; cancelar não mexe', async () => {
    cardapiosDoBuffet = [cardapio('c1', 'Premium', [RISOTO, PAO]), cardapio('c2', 'Simples', [{ ...PAO, porcao: 3 }])];
    const { orcamentoNovo } = await import('@/lib/precificacao');
    const store = await import('@/lib/precificacao-store');
    vi.mocked(store.buscarOrcamento).mockResolvedValueOnce({
      orcamento: { ...orcamentoNovo({ empresaId: 'emp1' }), id: 'orc-9', nome: 'Casamento', cliente_id: 'c0', convidados: 100 },
      itens: [{ receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 100, fator_correcao: 1, custo_unidade: 0.02 }],
      equipe: [],
    });
    abrir('/produtos/precificacao/orc-9');
    expect(await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA)).toHaveValue('100');

    // Cancelar.
    await escolher(/Premium/);
    expect(await screen.findByText('Usar o cardápio "Premium"', {}, ESPERA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText('Usar o cardápio "Premium"')).not.toBeInTheDocument(), ESPERA);
    expect(screen.queryByLabelText('Porção de Pão de queijo')).not.toBeInTheDocument();

    // Juntar: o risoto que já estava fica como estava; entra o pão de queijo.
    await escolher(/Premium/);
    fireEvent.click(await screen.findByRole('button', { name: 'Juntar aos pratos' }, ESPERA));
    expect(await screen.findByLabelText('Porção de Pão de queijo', {}, ESPERA)).toHaveValue('2');
    expect(screen.getAllByLabelText('Porção de Risoto de limão').map((c) => (c as HTMLInputElement).value)).toEqual(['100']);
    const { toast } = await import('sonner');
    expect(toast.success).toHaveBeenCalledWith('1 prato do Cardápio Premium entrou no orçamento.');

    // Trocar: só os pratos do cardápio.
    await escolher(/Simples/);
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar os pratos' }, ESPERA));
    await waitFor(() => expect(screen.queryByLabelText('Porção de Risoto de limão')).not.toBeInTheDocument(), ESPERA);
    expect(screen.getByLabelText('Porção de Pão de queijo')).toHaveValue('3');
  });

  it('salvar como novo pede o nome (travado vazio ou repetido) e grava os pratos; depois atualiza o mesmo', async () => {
    cardapiosDoBuffet = [cardapio('c1', 'Premium', [RISOTO])];
    abrir();
    await screen.findByText('Para quem', {}, ESPERA);
    // Sem prato, salvar fica travado.
    await abrirMenu();
    const travada = await screen.findByRole('option', { name: 'Salvar este cardápio como novo' }, ESPERA);
    expect(travada).toHaveAttribute('aria-disabled', 'true');
    expect(travada.parentElement).toHaveAttribute('title', 'Escolha os pratos primeiro');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByPlaceholderText('Buscar cardápio')).not.toBeInTheDocument(), ESPERA);

    fireEvent.click(screen.getByRole('button', { name: /Escolher os pratos/ }));
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    fireEvent.click(janela.getByRole('button', { name: /^Risotos/ }));
    fireEvent.click(janela.getByRole('button', { name: /Risoto de limão/ }));
    fireEvent.click(janela.getByRole('button', { name: 'Adicionar prato' }));
    await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), ESPERA);

    await abrirMenu();
    fireEvent.click(await screen.findByRole('option', { name: 'Salvar este cardápio como novo' }, ESPERA));
    const nome = await screen.findByLabelText('Nome do cardápio', {}, ESPERA);
    const botao = screen.getByRole('button', { name: 'Salvar' });
    expect(botao).toBeDisabled();
    expect(botao.parentElement).toHaveAttribute('title', 'Preencha os campos com borda vermelha');
    expect(nome).toHaveAttribute('placeholder', 'Ex.: Cardápio premium');
    fireEvent.change(nome, { target: { value: ' premium ' } });
    expect(screen.getByText('Já existe um cardápio pronto com esse nome.')).toBeInTheDocument();
    expect(botao).toBeDisabled();
    fireEvent.change(nome, { target: { value: 'Cardápio premium' } });
    fireEvent.click(botao);
    await waitFor(() => expect(salvarCardapioPronto).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarCardapioPronto.mock.calls[0]).toEqual(['emp1', {
      id: null, nome: 'Cardápio premium',
      itens: [{ receita_id: 'risoto', nome: 'Risoto de limão', categoria: 'Risotos', medida: 'g', porcao: 100, fator_correcao: 1 }],
      // O orçamento novo ainda não tem modelo: o cardápio sai sem preferência.
      layout: null,
    }]);
    const { toast } = await import('sonner');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Cardápio premium salvo. Os próximos orçamentos já podem usar.'), ESPERA);
    expect(await screen.findByRole('combobox', { name: 'Cardápio pronto: Cardápio premium' }, ESPERA)).toBeInTheDocument();

    // Mexeu na porção: "Atualizar o cardápio" troca os pratos dele, perguntando antes.
    fireEvent.change(screen.getByLabelText('Porção de Risoto de limão'), { target: { value: '90' } });
    await abrirMenu();
    fireEvent.click(await screen.findByRole('option', { name: 'Atualizar o cardápio Cardápio premium com estes pratos' }, ESPERA));
    expect(await screen.findByText('Trocar os pratos do cardápio "Cardápio premium" pelos deste orçamento?', {}, ESPERA)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trocar os pratos' }));
    await waitFor(() => expect(salvarCardapioPronto).toHaveBeenCalledTimes(2), ESPERA);
    expect(salvarCardapioPronto.mock.calls[1][1]).toMatchObject({ id: 'c11', nome: 'Cardápio premium', itens: [expect.objectContaining({ porcao: 90 })] });
  });

  // Pedido da dona, 19/10/2026: "escolher o modelo de layout que ele vai usar
  // ou se vai usar o resumido". O cardápio com layout manda a proposta sair
  // com ele, e o Salvar como novo já vem com o layout da proposta.
  it('o cardápio com layout: o resumo põe o resumo, o modelo põe o modelo; salvar como novo vem com o de agora', async () => {
    cardapiosDoBuffet = [
      { ...cardapio('c1', 'Premium', [RISOTO]), layout: 'resumo' },
      { ...cardapio('c2', 'Pro', [PAO]), layout: 'modelo-02' },
    ];
    const { orcamentoNovo } = await import('@/lib/precificacao');
    const store = await import('@/lib/precificacao-store');
    vi.mocked(store.buscarOrcamento).mockResolvedValue({
      orcamento: { ...orcamentoNovo({ empresaId: 'emp1' }), id: 'orc-9', nome: 'Casamento', cliente_id: 'c0', convidados: 100 },
      itens: [],
      equipe: [],
    });
    abrir('/produtos/precificacao/orc-9');
    // A proposta carregada (a aba Visual mostra a escolha), e de volta ao orçamento.
    fireEvent.click(await screen.findByRole('button', { name: 'Visual e PDF' }, ESPERA));
    const escolha = await screen.findByRole('radiogroup', { name: 'O que vai para o cliente' }, ESPERA);
    expect(within(escolha).getByRole('radio', { name: 'Proposta com layout' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Orçamento' }));

    const { toast } = await import('sonner');
    await escolher(/Premium/);
    expect(await screen.findByLabelText('Porção de Risoto de limão', {}, ESPERA)).toHaveValue('120');
    expect(toast.success).toHaveBeenCalledWith('Cardápio Premium aplicado com o resumo do evento.', { description: '1 prato no orçamento.' });
    fireEvent.click(screen.getByRole('button', { name: 'Visual e PDF' }));
    expect(within(await screen.findByRole('radiogroup', { name: 'O que vai para o cliente' }, ESPERA)).getByRole('radio', { name: 'Resumo do evento' }))
      .toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByRole('article', { name: 'Resumo do evento para o cliente' }, ESPERA)).toBeInTheDocument();

    // Outro cardápio, com modelo: a proposta volta a ter layout, com o modelo dele.
    fireEvent.click(screen.getByRole('button', { name: 'Orçamento' }));
    await escolher(/Pro/);
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar os pratos' }, ESPERA));
    expect(await screen.findByLabelText('Porção de Pão de queijo', {}, ESPERA)).toHaveValue('2');
    // O id modelo-02 se chama Modelo 03 na galeria.
    expect(toast.success).toHaveBeenCalledWith('Cardápio Pro aplicado com o layout Modelo 03.', { description: '1 prato no orçamento.' });
    fireEvent.click(screen.getByRole('button', { name: 'Visual e PDF' }));
    expect(within(await screen.findByRole('radiogroup', { name: 'O que vai para o cliente' }, ESPERA)).getByRole('radio', { name: 'Proposta com layout' }))
      .toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByText('Verde-petróleo e dourado', { exact: false }, ESPERA)).toBeInTheDocument();

    // Salvar como novo começa com o layout da proposta de agora.
    fireEvent.click(screen.getByRole('button', { name: 'Orçamento' }));
    await abrirMenu();
    fireEvent.click(await screen.findByRole('option', { name: 'Salvar este cardápio como novo' }, ESPERA));
    const janela = within(await screen.findByRole('dialog', {}, ESPERA));
    const layout = within(janela.getByText('Layout da proposta').closest('label')!).getByRole('combobox');
    expect(layout).toHaveTextContent('Modelo 03 · A4 vertical, verde-petróleo e dourado');
    fireEvent.change(janela.getByLabelText('Nome do cardápio'), { target: { value: 'Festa' } });
    fireEvent.click(janela.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarCardapioPronto).toHaveBeenCalledTimes(1), ESPERA);
    expect(salvarCardapioPronto.mock.calls[0][1]).toMatchObject({ id: null, nome: 'Festa', layout: 'modelo-02' });
    vi.mocked(store.buscarOrcamento).mockResolvedValue(null);
  });
});
