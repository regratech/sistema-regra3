// As telas de MODELO e a ordem que desce (pedido do dono, 06/10/2026).
//
// "O que o adm faz serve para todos, mas só muda se o usuário ainda não mexeu
// no dele." Nas telas de modelo isso vira:
//   - a ordem mostrada é a GRAVADA (a ordem fixa por entrega, que a tela usou
//     por um tempo, saiu: quem quer por entrega clica em "Entrega");
//   - o cabeçalho ordena UMA etapa, grava só aquela etapa (sem tirar a etapa
//     do lugar) e chama a propagação do modelo: pacote, evento sugerido ou
//     tipo de operação. Mover a etapa pelas setas também propaga;
//   - o aviso diz quantos eventos ou operações receberam, e a falha da
//     propagação (banco sem a migração) não desfaz a ordem do modelo;
//   - a gravação recusada desfaz: a ordem e a seta voltam às de antes do
//     clique, e o clique que já esperava na fila (calculado em cima da ordem
//     recusada) não grava;
//   - o prazo trocado no campo e o clique logo em seguida no cabeçalho
//     ordenam pelo prazo novo;
//   - a lista de eventos sugeridos guarda a ordem no banco: o admin grava o
//     PADRÃO, e a ordem que só existe para outro perfil cai para a do sistema;
//   - a ação nova entra no lugar pelo prazo (partes 3 e 4): sem tirar a etapa
//     do lugar e sem chamar a propagação da ordem; o prazo mudado leva a ação
//     ao lugar do prazo no modelo, também sem a propagação da ordem. Desde a
//     parte 4 vale também na etapa que não está toda em ordem de entrega (o
//     caso do dono, 45, 45, 50, 20); a única exceção é a seta do cabeçalho em
//     outra coluna, que deixa a etapa como está;
//   - a ação nova que a fila descarta (a gravação anterior do mesmo modelo
//     falhou) avisa em vez de sumir calada.
// Parte 5 ("ele deveria seguir o que está no adm"): ação nova, texto, prazo,
// etapa, exclusão e a data do evento sugerido descem aos eventos e operações
// que já existem pelos GATILHOS do banco (20261006220000), não pela
// propagação da ordem. A tela diz isso nos "i", nos avisos e nas confirmações
// de excluir (some só onde está pendente e sem mudança do buffet) e marca as
// consultas de ações como velhas depois de cada mudança no modelo.
// Quais etapas do buffet ficam de fora é decisão do banco (as RPCs
// propagar_ordem_* e os gatilhos); aqui o banco é de mentira e o que se
// confere é o que a tela pede a ele.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import type { DbActionTemplate, DbSuggestedEvent, DbSuggestedEventAction } from '@/lib/supabase-store';
import type { OperacaoTemplate, OperacaoTipo } from '@/lib/operacoes-store';
import type { OrdensDaTabela } from '@/lib/ordem-tabelas';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {}, cal: () => ({}), db: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/use-is-admin', () => ({ useIsAdmin: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/hooks/use-event-categories', () => ({
  useEventCategories: () => ({
    datas: { label: 'Datas comemorativas', shortLabel: 'Datas', color: '#C8912E', subcategories: ['Principais'] },
  }),
  useEventCategoriesDb: () => ({ data: { cats: [], subs: [] } }),
}));
vi.mock('@/components/ColunasPersonalizadasDialog', () => ({ default: () => null }));
vi.mock('@/components/operacoes/TipoPicker', () => ({
  default: ({ tipos, onChange }: { tipos: Array<{ key: string; label: string }>; onChange: (k: string) => void }) => (
    <div data-testid="tipo-picker">
      {tipos.map((x) => <button key={x.key} type="button" onClick={() => onChange(x.key)}>{`Tipo ${x.label}`}</button>)}
    </div>
  ),
}));
vi.mock('@/lib/colunas-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/colunas-store')>()),
  listarColunas: vi.fn(async () => []),
  renomearEtapaNasColunasDoEvento: vi.fn(async () => {}),
}));
// Os diálogos de ação nova usam o combobox com busca (popover do Radix); aqui
// basta um campo de texto com o mesmo rótulo.
vi.mock('@/components/ComboboxBusca', () => ({
  default: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
    <input aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

// ── O banco de mentira ────────────────────────────────────────────────────

const tpl = (id: string, bloco: string, sort_order: number, what_to_do: string, days: number | null): DbActionTemplate => ({
  id, event_category: 'datas', event_subcategory: 'Principais', category_key: bloco, what_to_do,
  days_to_delivery: days, sort_order, editable: true, hideable: true, campos_extras: {},
});
const montarPacote = () => [
  tpl('t1', 'Produção de fotos', 1, 'Fotografar os pratos', 5),
  tpl('t2', 'Produção de fotos', 2, 'Briefing do fotógrafo', 30),
  tpl('t3', 'Produção de fotos', 3, 'Revisar as fotos', null),
  tpl('t4', 'Divulgação', 4, 'Postar no Instagram', 10),
];
let pacoteNoBanco: DbActionTemplate[] = [];

const sugestao = (id: string, name: string, event_date: string): DbSuggestedEvent => ({
  id, name, event_date, sales_potential: 'Alto', event_category: 'datas', event_subcategory: 'Principais',
  suggestion: null, visible: true,
} as DbSuggestedEvent);
const SUGERIDOS = [
  sugestao('s-natal', 'Natal', '2026-12-25'),
  sugestao('s-pascoa', 'Páscoa', '2026-04-05'),
  sugestao('s-ano', 'Ano novo', '2026-12-31'),
];

const acaoSug = (id: string, bloco: string, sort_order: number, what_to_do: string, days: number | null): DbSuggestedEventAction => ({
  id, suggested_event_id: 's-natal', category_key: bloco, what_to_do, days_to_delivery: days, sort_order, editable: true,
});
let acoesDaSugestao: DbSuggestedEventAction[] = [];

// Aplica a gravação no "banco": a releitura depois da rajada tem de trazer a
// ordem nova, senão a tela voltaria para a velha.
const aplicar = <T extends { id: string; sort_order: number }>(lista: T[], u: Array<{ id: string; sort_order: number }>) =>
  lista.map((x) => ({ ...x, sort_order: u.find((y) => y.id === x.id)?.sort_order ?? x.sort_order }))
    .sort((a, b) => a.sort_order - b.sort_order);

const updateTemplateOrder = vi.fn(async (u: Array<{ id: string; sort_order: number }>) => {
  pacoteNoBanco = aplicar(pacoteNoBanco, u);
});
const updateSuggestedActionOrder = vi.fn(async (u: Array<{ id: string; sort_order: number }>) => {
  acoesDaSugestao = aplicar(acoesDaSugestao, u);
});
// Texto e prazo do pacote e do evento sugerido (gravam no blur).
const updateTemplate = vi.fn(async (id: string, patch: Partial<DbActionTemplate>) => {
  pacoteNoBanco = pacoteNoBanco.map((t) => (t.id === id ? { ...t, ...patch } : t));
});
const updateSuggestedEventAction = vi.fn(async (id: string, patch: Partial<DbSuggestedEventAction>) => {
  acoesDaSugestao = acoesDaSugestao.map((a) => (a.id === id ? { ...a, ...patch } : a));
});
// Ação nova: o banco devolve a linha gravada, com o id.
let novas = 0;
const addTemplate = vi.fn(async (t: Omit<DbActionTemplate, 'id'>) => {
  const nova = { ...t, id: `t-nova-${++novas}` } as DbActionTemplate;
  pacoteNoBanco = [...pacoteNoBanco, nova].sort((a, b) => a.sort_order - b.sort_order);
  return nova;
});
const addSuggestedEventAction = vi.fn(async (a: Omit<DbSuggestedEventAction, 'id'>) => {
  const nova = { ...a, id: `n-nova-${++novas}` } as DbSuggestedEventAction;
  acoesDaSugestao = [...acoesDaSugestao, nova].sort((x, y) => x.sort_order - y.sort_order);
  return nova;
});
// Exclusões, etapa renomeada e os dados do evento sugerido (parte 5: tudo
// isso desce pelo banco; a tela só grava e marca as ações como velhas).
const deleteTemplate = vi.fn(async (id: string) => {
  pacoteNoBanco = pacoteNoBanco.filter((t) => t.id !== id);
});
const deleteTemplateBlock = vi.fn(async (_c: string, _s: string, bloco: string) => {
  pacoteNoBanco = pacoteNoBanco.filter((t) => t.category_key !== bloco);
});
const renameTemplateBlock = vi.fn(async (_c: string, _s: string, de: string, para: string) => {
  pacoteNoBanco = pacoteNoBanco.map((t) => (t.category_key === de ? { ...t, category_key: para } : t));
});
const deleteSuggestedEventAction = vi.fn(async (id: string) => {
  acoesDaSugestao = acoesDaSugestao.filter((a) => a.id !== id);
});
const deleteSuggestedBlock = vi.fn(async (_s: string, bloco: string) => {
  acoesDaSugestao = acoesDaSugestao.filter((a) => a.category_key !== bloco);
});
const renameSuggestedBlock = vi.fn(async (_s: string, de: string, para: string) => {
  acoesDaSugestao = acoesDaSugestao.map((a) => (a.category_key === de ? { ...a, category_key: para } : a));
});
const updateSuggestedEvent = vi.fn(async (_id: string, _patch: Partial<DbSuggestedEvent>) => {});
const importCategoryPackToSuggestion = vi.fn(async (_s: DbSuggestedEvent) => 0);
// O cadeado do pacote: o banco devolve quantas cópias travou (eventos mais
// operações do pacote, a soma de propagate_trava_acao).
const propagarTravaDaAcao = vi.fn(
  async (_c: string, _s: string, _bloco: string, _texto: string, _editable: boolean, _hideable: boolean) => 2,
);

vi.mock('@/lib/supabase-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase-store')>()),
  getSuggestedEventsAdmin: vi.fn(async () => SUGERIDOS),
  getTemplates: vi.fn(async () => pacoteNoBanco),
  getActionCatalog: vi.fn(async () => ({ etapas: [], acoesPorEtapa: {} })),
  getSuggestedEventActions: vi.fn(async () => acoesDaSugestao),
  importCategoryPackToSuggestion: (s: DbSuggestedEvent) => importCategoryPackToSuggestion(s),
  updateTemplateOrder: (u: Array<{ id: string; sort_order: number }>) => updateTemplateOrder(u),
  updateSuggestedActionOrder: (u: Array<{ id: string; sort_order: number }>) => updateSuggestedActionOrder(u),
  updateTemplate: (id: string, patch: Partial<DbActionTemplate>) => updateTemplate(id, patch),
  updateSuggestedEventAction: (id: string, patch: Partial<DbSuggestedEventAction>) => updateSuggestedEventAction(id, patch),
  addTemplate: (t: Omit<DbActionTemplate, 'id'>) => addTemplate(t),
  addSuggestedEventAction: (a: Omit<DbSuggestedEventAction, 'id'>) => addSuggestedEventAction(a),
  deleteTemplate: (id: string) => deleteTemplate(id),
  deleteTemplateBlock: (c: string, s: string, b: string) => deleteTemplateBlock(c, s, b),
  renameTemplateBlock: (c: string, s: string, de: string, para: string) => renameTemplateBlock(c, s, de, para),
  deleteSuggestedEventAction: (id: string) => deleteSuggestedEventAction(id),
  deleteSuggestedBlock: (s: string, b: string) => deleteSuggestedBlock(s, b),
  renameSuggestedBlock: (s: string, de: string, para: string) => renameSuggestedBlock(s, de, para),
  updateSuggestedEvent: (id: string, patch: Partial<DbSuggestedEvent>) => updateSuggestedEvent(id, patch),
  propagarTravaDaAcao: (c: string, s: string, b: string, t: string, e: boolean, h: boolean) =>
    propagarTravaDaAcao(c, s, b, t, e, h),
}));

const propagarOrdemPacote = vi.fn(async (_c: string, _s: string) => 7);
const propagarOrdemSugestao = vi.fn(async (_id: string) => 3);
const propagarOrdemTipoOperacao = vi.fn(async (_t: string) => 2);
vi.mock('@/lib/ordem-propria', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordem-propria')>()),
  propagarOrdemPacote: (c: string, s: string) => propagarOrdemPacote(c, s),
  propagarOrdemSugestao: (id: string) => propagarOrdemSugestao(id),
  propagarOrdemTipoOperacao: (t: string) => propagarOrdemTipoOperacao(t),
}));

let ordensSalvas: OrdensDaTabela = { minha: null, padrao: null };
const salvarOrdemTabela = vi.fn(async (_t: string, _c: string, _a: boolean, _p: boolean) => {});
vi.mock('@/lib/ordem-tabelas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordem-tabelas')>()),
  lerOrdensDaTabela: vi.fn(async () => ordensSalvas),
  salvarOrdemTabela: (t: string, c: string, a: boolean, p: boolean) => salvarOrdemTabela(t, c, a, p),
  limparOrdemTabela: vi.fn(async () => {}),
}));

const TIPOS: OperacaoTipo[] = [
  { key: 'social', label: 'Social', color: '#C8912E', sort_order: 10, active: true, pacote_categoria: null, pacote_subcategoria: null },
  { key: 'corporativo', label: 'Corporativo', color: '#2E6F73', sort_order: 20, active: true, pacote_categoria: null, pacote_subcategoria: null },
];
const opTpl = (id: string, bloco: string, sort_order: number, what_to_do: string, days: number | null): OperacaoTemplate => ({
  id, tipo_key: 'social', bloco, what_to_do, days_to_delivery: days, sort_order, editable: true, hideable: true,
});
let templatesDoTipo: OperacaoTemplate[] = [];
const TEMPLATES_CORPORATIVO: OperacaoTemplate[] = [
  { id: 'c1', tipo_key: 'corporativo', bloco: 'Coquetel', what_to_do: 'Fechar o cardápio', days_to_delivery: 20, sort_order: 10, editable: true, hideable: true },
];
const salvarOrdemDosTemplates = vi.fn(async (u: Array<{ id: string; sort_order: number }>) => {
  templatesDoTipo = aplicar(templatesDoTipo, u);
});
type NovoDoTipo = Omit<OperacaoTemplate, 'id' | 'editable' | 'hideable'>;
const addTemplateDoTipo = vi.fn(async (t: NovoDoTipo) => {
  const nova: OperacaoTemplate = { editable: true, hideable: true, ...t, id: `o-nova-${++novas}` };
  templatesDoTipo = [...templatesDoTipo, nova].sort((a, b) => a.sort_order - b.sort_order);
  return nova;
});
const updateTemplateDoTipo = vi.fn(async (id: string, patch: Partial<OperacaoTemplate>) => {
  templatesDoTipo = templatesDoTipo.map((x) => (x.id === id ? { ...x, ...patch } : x));
});
const deleteTemplateDoTipo = vi.fn(async (id: string) => {
  templatesDoTipo = templatesDoTipo.filter((x) => x.id !== id);
});
const deleteBlocoDoTipo = vi.fn(async (_tipo: string, bloco: string) => {
  templatesDoTipo = templatesDoTipo.filter((x) => x.bloco !== bloco);
});
vi.mock('@/lib/operacoes-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/operacoes-store')>()),
  getTipos: vi.fn(async () => TIPOS),
  getTemplateCountsPorTipo: vi.fn(async () => ({})),
  getTemplates: vi.fn(async (tipo: string) => (tipo === 'social' ? templatesDoTipo : TEMPLATES_CORPORATIVO)),
  salvarOrdemDosTemplates: (u: Array<{ id: string; sort_order: number }>) => salvarOrdemDosTemplates(u),
  addTemplate: (t: NovoDoTipo) => addTemplateDoTipo(t),
  updateTemplate: (id: string, patch: Partial<OperacaoTemplate>) => updateTemplateDoTipo(id, patch),
  deleteTemplate: (id: string) => deleteTemplateDoTipo(id),
  deleteBloco: (tipo: string, bloco: string) => deleteBlocoDoTipo(tipo, bloco),
}));

import GerenciarEventosPage from '@/pages/GerenciarEventosPage';
import EditarAcoesEventosPage from '@/pages/EditarAcoesEventosPage';
import { FALTA_ATUALIZAR_O_BANCO } from '@/lib/ordem-propria';
import { ACAO_NOVA_DESCARTADA, getSuggestedEventsAdmin } from '@/lib/supabase-store';

// O cliente da tela que está aberta, com o invalidateQueries espiado: a
// parte 5 confere que cada mudança no modelo marca as ações como velhas.
let qcDoTeste!: QueryClient;
const comClient = (ui: ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(qc, 'invalidateQueries');
  qcDoTeste = qc;
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

/** As chaves que a tela marcou como velhas até agora. */
const chavesInvalidadas = () =>
  vi.mocked(qcDoTeste.invalidateQueries).mock.calls.map(([filtro]) => filtro?.queryKey);
// As famílias de acoes-sync.ts: o evento e Próximas Ações; a operação e o
// que lê todas as ações das operações.
const ACOES_DE_CAMPANHA = [['proximas-acoes'], ['evento']];
const ACOES_DE_OPERACAO = [['operacao-acoes'], ['operacao-acoes-todas']];

/** Os textos das ações de uma tabela, de cima para baixo. */
const textosDa = (tabela: HTMLElement) =>
  within(tabela).getAllByRole('textbox').map((el) => (el as HTMLInputElement | HTMLTextAreaElement).value);

/** O cabeçalho (th) de uma coluna numa tabela. */
const cabecalho = (tabela: HTMLElement, rotulo: string) => within(tabela).getByText(rotulo).closest('th')!;

beforeEach(() => {
  vi.clearAllMocks();
  pacoteNoBanco = montarPacote();
  acoesDaSugestao = [
    acaoSug('n1', 'Criação', 1, 'Montar o cardápio', 20),
    acaoSug('n2', 'Criação', 2, 'Aprovar a arte', 40),
  ];
  templatesDoTipo = [
    opTpl('o1', 'Pré-produção', 10, 'Visita técnica', 15),
    opTpl('o2', 'Pré-produção', 20, 'Contratar equipe', 45),
    opTpl('o3', 'Dia do evento', 30, 'Montagem', 0),
  ];
  ordensSalvas = { minha: null, padrao: null };
  propagarOrdemPacote.mockImplementation(async () => 7);
  propagarOrdemSugestao.mockImplementation(async () => 3);
  propagarOrdemTipoOperacao.mockImplementation(async () => 2);
});

// ── Ações padrão (pacote) ─────────────────────────────────────────────────

async function abrirPacote() {
  comClient(<GerenciarEventosPage />);
  fireEvent.click(screen.getByTitle('Ações padrão'));
  await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
  return screen.getAllByRole('table');
}

describe('Ações padrão: a ordem do pacote', () => {
  it('mostra a ordem gravada, não a ordem por entrega', async () => {
    const [fotos] = await abrirPacote();
    expect(textosDa(fotos)).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
  });

  it('clicar em "Entrega" ordena só a etapa, grava os números dela e leva a ordem aos eventos', async () => {
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'Entrega'));

    // Na hora: o que vence antes primeiro, sem prazo no fim.
    expect(textosDa(fotos)).toEqual(['Briefing do fotógrafo', 'Fotografar os pratos', 'Revisar as fotos']);
    expect(cabecalho(fotos, 'Entrega')).toHaveAttribute('aria-sort', 'ascending');

    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledWith('datas', 'Principais'));
    // Os números que a etapa já tinha (1 e 2), trocados entre si: a outra
    // etapa nem entra na gravação.
    expect(updateTemplateOrder).toHaveBeenCalledWith([
      { id: 't1', sort_order: 2 },
      { id: 't2', sort_order: 1 },
    ]);
    expect(toast.success).toHaveBeenCalledWith(
      'Ordem salva e aplicada em 7 eventos e operações.', expect.objectContaining({ id: 'ordem-do-modelo' }),
    );
  });

  it('o segundo clique inverte e grava de novo', async () => {
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'Entrega'));
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
    fireEvent.click(cabecalho(screen.getAllByRole('table')[0], 'Entrega'));
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(2));
    const tabela = screen.getAllByRole('table')[0];
    expect(cabecalho(tabela, 'Entrega')).toHaveAttribute('aria-sort', 'descending');
    expect(textosDa(tabela)).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
  });

  it('mover a etapa também leva a ordem, e uma rajada de cliques propaga uma vez', async () => {
    // A primeira gravação demora: o segundo clique chega com ela na fila.
    let soltar!: () => void;
    updateTemplateOrder.mockImplementationOnce(async (u) => {
      await new Promise<void>((r) => { soltar = r; });
      pacoteNoBanco = aplicar(pacoteNoBanco, u);
    });
    await abrirPacote();
    fireEvent.click(screen.getAllByTitle('Mover etapa para baixo')[0]);
    // O segundo clique é na tela já redesenhada, como o admin vê: "Produção
    // de fotos" agora é a segunda etapa e volta para cima.
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Postar no Instagram']));
    fireEvent.click(screen.getAllByTitle('Mover etapa para cima')[1]);
    await waitFor(() => expect(updateTemplateOrder).toHaveBeenCalledTimes(1));
    soltar();
    await waitFor(() => expect(updateTemplateOrder).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
    expect(propagarOrdemPacote).toHaveBeenCalledWith('datas', 'Principais');
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
  });

  it('sem a migração no banco, a ordem fica no modelo e o aviso explica o que faltou', async () => {
    propagarOrdemPacote.mockRejectedValue(new Error(FALTA_ATUALIZAR_O_BANCO));
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'O que fazer'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(updateTemplateOrder).toHaveBeenCalled();
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('não chegou aos eventos e operações');
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain(FALTA_ATUALIZAR_O_BANCO);
    // A tela não desfaz: a ordem nova está gravada no pacote.
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Briefing do fotógrafo', 'Fotografar os pratos', 'Revisar as fotos']);
  });

  it('nenhum evento segue o pacote: o aviso diz isso em vez de "0 receberam"', async () => {
    propagarOrdemPacote.mockImplementation(async () => 0);
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'Entrega'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Ordem salva. Nenhum evento existente segue este pacote.', expect.anything(),
    ));
  });

  it('etapa já na ordem pedida não grava nada, mas leva a ordem aos eventos (os de antes desta regra)', async () => {
    const [, divulgacao] = await abrirPacote();
    fireEvent.click(cabecalho(divulgacao, 'O que fazer'));
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
    expect(updateTemplateOrder).not.toHaveBeenCalled();
  });

  it('gravação recusada avisa, não propaga e volta a ordem e a seta de antes', async () => {
    updateTemplateOrder.mockRejectedValueOnce(new Error('Sem permissão'));
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'Entrega'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
    const tabela = screen.getAllByRole('table')[0];
    expect(textosDa(tabela)).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
    // Sem a seta presa em "crescente": o próximo clique em "Entrega" volta a
    // ser crescente, que é o que o admin pediu e não entrou.
    expect(cabecalho(tabela, 'Entrega')).toHaveAttribute('aria-sort', 'none');
  });

  it('prazo trocado e clique direto em "Entrega" ordena pelo prazo novo', async () => {
    const [fotos] = await abrirPacote();
    // "Revisar as fotos" estava sem prazo; passa a 60 dias antes do evento.
    const prazo = within(fotos).getAllByRole('spinbutton')[2];
    fireEvent.change(prazo, { target: { value: '60' } });
    // O blur sai no mousedown do cabeçalho; o clique vem antes de a gravação voltar.
    fireEvent.blur(prazo);
    fireEvent.click(cabecalho(fotos, 'Entrega'));

    // Pelo prazo velho (sem prazo) ela iria para o fim; foi para o topo.
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Revisar as fotos', 'Briefing do fotógrafo', 'Fotografar os pratos']);
    expect(updateTemplate).toHaveBeenCalledWith('t3', { days_to_delivery: 60 });
    // Desde a parte 4 o prazo mudado já leva a linha ao lugar do prazo (a
    // etapa 5, 30, sem prazo não está em ordem de entrega, e isso não segura
    // mais), e o clique em "Entrega" arruma o resto. O banco fica na ordem da tela.
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(pacoteNoBanco.filter((t) => t.category_key === 'Produção de fotos').map((t) => t.id))
      .toEqual(['t3', 't2', 't1']));
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Revisar as fotos', 'Briefing do fotógrafo', 'Fotografar os pratos']);
  });
});

// ── Eventos sugeridos ─────────────────────────────────────────────────────

const nomesDaLista = () =>
  within(screen.getAllByRole('table')[0]).getAllByRole('row').slice(1).map((tr) => tr.querySelector('td')?.textContent);

describe('Eventos sugeridos: a ordem da lista', () => {
  it('sem nada guardado, a de sempre: data mais antiga primeiro', async () => {
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toEqual(['Páscoa', 'Natal', 'Ano novo']));
  });

  it('o padrão guardado vale, e o clique do admin grava o PADRÃO', async () => {
    ordensSalvas = { minha: null, padrao: { coluna: 'name', asc: true } };
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toEqual(['Ano novo', 'Natal', 'Páscoa']));

    fireEvent.click(screen.getByRole('button', { name: 'Evento' }));
    await waitFor(() => expect(nomesDaLista()).toEqual(['Páscoa', 'Natal', 'Ano novo']));
    expect(salvarOrdemTabela).toHaveBeenCalledWith('admin.eventos-sugeridos', 'name', false, true);
  });

  it('coluna guardada que esta lista não tem cai para a ordem do sistema', async () => {
    ordensSalvas = { minha: null, padrao: { coluna: 'buffet', asc: false } };
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toEqual(['Páscoa', 'Natal', 'Ano novo']));
  });
});

// ── Editor do evento sugerido ─────────────────────────────────────────────

describe('Evento sugerido: a ordem das ações', () => {
  it('o cabeçalho ordena a etapa, grava e leva a ordem aos calendários que têm o evento', async () => {
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toHaveLength(3));
    const linhaNatal = screen.getAllByRole('row').find((tr) => tr.textContent?.includes('Natal'))!;
    fireEvent.click(within(linhaNatal).getByTitle('Editar evento e ações padrão'));

    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    const tabela = screen.getAllByRole('table')[0];
    fireEvent.click(cabecalho(tabela, 'Entrega'));

    await waitFor(() => expect(propagarOrdemSugestao).toHaveBeenCalledWith('s-natal'));
    expect(updateSuggestedActionOrder).toHaveBeenCalledWith([
      { id: 'n1', sort_order: 2 },
      { id: 'n2', sort_order: 1 },
    ]);
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Aprovar a arte', 'Montar o cardápio']);
    expect(toast.success).toHaveBeenCalledWith('Ordem salva e aplicada em 3 eventos.', expect.anything());
  });

  it('prazo trocado e clique direto no cabeçalho ordena pelo prazo novo', async () => {
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toHaveLength(3));
    const linhaNatal = screen.getAllByRole('row').find((tr) => tr.textContent?.includes('Natal'))!;
    fireEvent.click(within(linhaNatal).getByTitle('Editar evento e ações padrão'));
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());

    // "Montar o cardápio" passa de 20 para 50 dias: já vence antes de "Aprovar a arte" (40).
    const tabela = screen.getAllByRole('table')[0];
    const prazo = within(tabela).getAllByRole('spinbutton')[0];
    fireEvent.change(prazo, { target: { value: '50' } });
    fireEvent.blur(prazo);
    fireEvent.click(cabecalho(tabela, 'Entrega'));

    // Pelo prazo novo a etapa já está na ordem: nada a gravar, só levar aos eventos.
    await waitFor(() => expect(propagarOrdemSugestao).toHaveBeenCalledWith('s-natal'));
    expect(updateSuggestedEventAction).toHaveBeenCalledWith('n1', { days_to_delivery: 50 });
    expect(updateSuggestedActionOrder).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Montar o cardápio', 'Aprovar a arte']);
  });
});

// ── Editar ações de eventos (padrão de cada tipo de operação) ────────────

describe('Editar ações de eventos: a ordem do tipo', () => {
  async function abrir() {
    comClient(<EditarAcoesEventosPage />);
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
    return screen.getAllByRole('table');
  }

  it('o cabeçalho ordena a etapa, grava só ela e leva a ordem às operações do tipo', async () => {
    const [pre] = await abrir();
    expect(textosDa(pre)).toEqual(['Visita técnica', 'Contratar equipe']);
    fireEvent.click(cabecalho(pre, 'Entrega'));

    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Contratar equipe', 'Visita técnica']);
    await waitFor(() => expect(propagarOrdemTipoOperacao).toHaveBeenCalledWith('social'));
    expect(salvarOrdemDosTemplates).toHaveBeenCalledWith([
      { id: 'o1', sort_order: 20 },
      { id: 'o2', sort_order: 10 },
    ]);
    expect(toast.success).toHaveBeenCalledWith('Ordem salva e aplicada em 2 operações.', expect.anything());
  });

  it('mover a etapa também leva a ordem às operações', async () => {
    await abrir();
    fireEvent.click(screen.getAllByTitle('Mover etapa para baixo')[0]);
    await waitFor(() => expect(propagarOrdemTipoOperacao).toHaveBeenCalledTimes(1));
    expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1);
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Montagem']);
  });

  it('gravação recusada volta a ordem e a seta de antes, e não propaga', async () => {
    salvarOrdemDosTemplates.mockRejectedValueOnce(new Error('Sem permissão'));
    const [pre] = await abrir();
    fireEvent.click(cabecalho(pre, 'Entrega'));
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Contratar equipe', 'Visita técnica']);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Visita técnica', 'Contratar equipe']));
    expect(cabecalho(screen.getAllByRole('table')[0], 'Entrega')).toHaveAttribute('aria-sort', 'none');
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });

  it('com outro clique na fila, a recusa descarta o seguinte (calculado em cima dela) e a tela volta ao começo', async () => {
    let recusar!: () => void;
    salvarOrdemDosTemplates.mockImplementationOnce(
      () => new Promise<void>((_, rejeitar) => { recusar = () => rejeitar(new Error('Sem permissão')); }),
    );
    const [pre] = await abrir();
    fireEvent.click(cabecalho(pre, 'Entrega'));
    fireEvent.click(screen.getAllByTitle('Mover etapa para baixo')[0]);
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Montagem']);
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1));
    recusar();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Visita técnica', 'Contratar equipe']));
    expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1);
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
    expect(cabecalho(screen.getAllByRole('table')[0], 'Entrega')).toHaveAttribute('aria-sort', 'none');
  });

  it('trocar de tipo e voltar com a gravação na fila não pinta a ordem velha', async () => {
    let soltar!: () => void;
    salvarOrdemDosTemplates.mockImplementationOnce(async (u) => {
      await new Promise<void>((r) => { soltar = r; });
      templatesDoTipo = aplicar(templatesDoTipo, u);
    });
    const [pre] = await abrir();
    fireEvent.click(cabecalho(pre, 'Entrega'));
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Contratar equipe', 'Visita técnica']);

    fireEvent.click(screen.getByRole('button', { name: 'Tipo Corporativo' }));
    await waitFor(() => expect(screen.getByDisplayValue('Fechar o cardápio')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Tipo Social' }));
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Contratar equipe', 'Visita técnica']);

    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1));
    soltar();
    await waitFor(() => expect(propagarOrdemTipoOperacao).toHaveBeenCalledWith('social'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Contratar equipe', 'Visita técnica']));
  });

  it('o "i" do pacote não diz mais que as operações existentes ficam como estão', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre este pacote de ações' }));
    expect(await screen.findByText(/O que muda aqui chega também às operações deste tipo que já existem/)).toBeInTheDocument();
    expect(screen.queryByText(/Operações existentes não são alteradas/)).not.toBeInTheDocument();
    // Parte 5: texto, prazo e ação nova também descem (antes "valem para as próximas operações").
    expect(screen.queryByText(/próximas/)).not.toBeInTheDocument();
    expect(screen.getByText(/texto, prazo e nome da etapa mudam onde o buffet não mexeu/)).toBeInTheDocument();
    // A operação que já passou sem nada pendente fica fora do conteúdo e da ordem (decisão do dono de 07/10/2026).
    expect(screen.getByText(
      /A operação que já passou e não tem mais nada pendente não recebe ação nova nem mudança de texto, prazo, etapa ou ordem/,
    )).toBeInTheDocument();
    // A exclusão lista os quatro campos que o banco confere (a coluna
    // personalizada preenchida não segura a ação).
    expect(screen.getByText(
      /a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem no responsável/,
    )).toBeInTheDocument();
    // A ordem: o que o banco faz na etapa que o buffet ordenou (a ação nova e
    // o prazo mudado entram pelo prazo nela, menos na ordenada por outra coluna).
    expect(screen.getByText(/A ação nova e o prazo mudado vão para o lugar do prazo mesmo ali, menos onde ele ordenou por outra coluna/))
      .toBeInTheDocument();
    expect(screen.queryByText(/A ordem das ações só não muda/)).not.toBeInTheDocument();
    expect(screen.getByText(/as travas de editar e ocultar valem para todas/)).toBeInTheDocument();
    // Parte 4: o prazo vale mesmo na etapa arrumada de outro jeito.
    expect(screen.getByText(/Vale mesmo numa etapa arrumada de outro jeito/)).toBeInTheDocument();
    expect(screen.queryByText(/Etapa arrumada de outro jeito fica como está/)).not.toBeInTheDocument();
    expect(screen.getByText(
      /Só a etapa com a seta do cabeçalho em outra coluna, ou na entrega ao contrário, fica como está/,
    )).toBeInTheDocument();
    expect(screen.getByText(/A seta vale até recarregar a página ou sair desta tela/)).toBeInTheDocument();
  });
});

// ── A ordem de entrega (partes 3 e 4) ─────────────────────────────────────
//
// O dono abriu a etapa Comercial (tipo Social) e viu 45, 45, 50, 20: cada ação
// nova tinha ido para o fim. "Por que ainda não arrumou." Depois da
// renumeração da migração a etapa fica 50, 45, 45, 20. Na parte 4 ele pediu
// mais: "por padrão deixa sempre na ordem do mais recente para o mais distante
// as ações, mesmo quando ele cria um ou quando um adm cria". A nova entra pelo
// prazo mesmo na etapa que não está toda em ordem; só a seta do cabeçalho em
// outra coluna a manda para o fim.

/** Espera a fila assentar quando o que se confere é que NADA aconteceu. */
const assentar = () => new Promise((r) => setTimeout(r, 30));

/** Ordem em que dois mocks foram chamados pela primeira vez. */
const antesDe = (a: { mock: { invocationCallOrder: number[] } }, b: { mock: { invocationCallOrder: number[] } }) =>
  a.mock.invocationCallOrder[0] < b.mock.invocationCallOrder[0];

// A etapa Comercial do dono depois da renumeração: em ordem de entrega.
const pacoteEmOrdem = () => [
  tpl('c1', 'Comercial', 1, 'Fechar a data', 50),
  tpl('c2', 'Comercial', 2, 'Enviar contrato', 45),
  tpl('c3', 'Comercial', 3, 'Visita ao salão', 45),
  tpl('c4', 'Comercial', 4, 'Confirmar o sinal', 20),
  tpl('p1', 'Pós-venda', 5, 'Pesquisa de satisfação', -5),
];

/** Preenche e confirma o diálogo de ação nova que estiver aberto. */
async function preencherAcaoNova(texto: string, dias: string, confirmar: string, etapa?: string) {
  const dialogo = await screen.findByRole('dialog');
  if (etapa) fireEvent.change(within(dialogo).getByLabelText('Escolher etapa...'), { target: { value: etapa } });
  fireEvent.change(within(dialogo).getByLabelText('Escolher ou descrever a ação...'), { target: { value: texto } });
  fireEvent.change(within(dialogo).getByRole('spinbutton'), { target: { value: dias } });
  fireEvent.click(within(dialogo).getByRole('button', { name: confirmar }));
}

describe('Ações padrão: a ação nova e o prazo mudado vão pelo prazo', () => {
  it('o "i" do pacote diz que vale mesmo na etapa arrumada de outro jeito, menos com a seta em outra coluna', async () => {
    await abrirPacote();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre o pacote' }));
    expect(await screen.findByText(/mesmo numa etapa arrumada de outro jeito/)).toBeInTheDocument();
    // A exceção inteira (outra coluna ou a entrega ao contrário) e quanto ela
    // dura: a seta é estado da tela e some no F5.
    expect(screen.getByText(
      /Só a etapa com a seta do cabeçalho em outra coluna, ou na entrega ao contrário, fica como está/,
    )).toBeInTheDocument();
    expect(screen.getByText(/A seta vale até recarregar a página ou sair desta tela/)).toBeInTheDocument();
    expect(screen.queryByText(/Etapa arrumada de outro jeito fica como está/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ordenada pelo cabeçalho de outra coluna/)).not.toBeInTheDocument();
  });

  it('a ação nova entra pelo prazo, sem tirar a etapa do lugar e sem a propagação da ordem (quem leva aos eventos é o banco)', async () => {
    pacoteNoBanco = pacoteEmOrdem();
    await abrirPacote();
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await preencherAcaoNova('Degustação', '30', 'Adicionar');

    await waitFor(() => expect(addTemplate).toHaveBeenCalledTimes(1));
    expect(addTemplate).toHaveBeenCalledWith(expect.objectContaining({
      category_key: 'Comercial', what_to_do: 'Degustação', days_to_delivery: 30, sort_order: 4,
    }));
    // A vaga abre ANTES de inserir: só as que vêm depois andam uma casa, e a
    // etapa seguinte continua depois da Comercial (nada intercalado).
    expect(updateTemplateOrder).toHaveBeenCalledWith([{ id: 'c4', sort_order: 5 }, { id: 'p1', sort_order: 6 }]);
    expect(antesDe(updateTemplateOrder, addTemplate)).toBe(true);
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Enviar contrato', 'Visita ao salão', 'Degustação', 'Confirmar o sinal',
    ]));
    expect(textosDa(screen.getAllByRole('table')[1])).toEqual(['Pesquisa de satisfação']);
    expect(toast.success).toHaveBeenCalledWith(
      'Ação adicionada em "Comercial". Chega também aos eventos e às operações que já seguem este pacote.',
    );
    // Parte 5: o banco já pôs a ação nos eventos e nas degustações; as telas de ações leem de novo.
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]));
    await assentar();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });

  // Parte 4: até a parte 3 a etapa fora de ordem mandava a nova para o fim
  // (a de 30 ia depois da de 20). Agora ela entra pelo prazo mesmo assim.
  it('etapa fora de ordem (a do dono antes da renumeração): a nova entra pelo prazo mesmo assim', async () => {
    pacoteNoBanco = [
      tpl('c1', 'Comercial', 1, 'Enviar contrato', 45),
      tpl('c2', 'Comercial', 2, 'teste', 45),
      tpl('c3', 'Comercial', 3, 'ação teste', 50),
      tpl('c4', 'Comercial', 4, 'teste 2 ação', 20),
      tpl('p1', 'Pós-venda', 5, 'Pesquisa de satisfação', -5),
    ];
    await abrirPacote();
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await preencherAcaoNova('Degustação', '30', 'Adicionar');

    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Enviar contrato', 'teste', 'ação teste', 'Degustação', 'teste 2 ação',
    ]));
    // Depois da de 50 (a última que vence antes), com número dentro da etapa:
    // as que vêm depois andam uma casa, e a etapa seguinte continua depois.
    expect(addTemplate).toHaveBeenCalledWith(expect.objectContaining({ category_key: 'Comercial', sort_order: 4 }));
    expect(updateTemplateOrder).toHaveBeenCalledWith([{ id: 'c4', sort_order: 5 }, { id: 'p1', sort_order: 6 }]);
    expect(textosDa(screen.getAllByRole('table')[1])).toEqual(['Pesquisa de satisfação']);
    await assentar();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });

  it('"Nova etapa" com uma etapa que já existe segue a regra; etapa nova vai para o fim do pacote', async () => {
    pacoteNoBanco = pacoteEmOrdem();
    await abrirPacote();
    fireEvent.click(screen.getByTitle('Nova etapa'));
    await preencherAcaoNova('Revisar o contrato', '46', 'Adicionar', 'Comercial');
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Revisar o contrato', 'Enviar contrato', 'Visita ao salão', 'Confirmar o sinal',
    ]));
    expect(addTemplate).toHaveBeenLastCalledWith(expect.objectContaining({ category_key: 'Comercial', sort_order: 2 }));

    fireEvent.click(screen.getByTitle('Nova etapa'));
    await preencherAcaoNova('Agradecer a família', '-2', 'Adicionar', 'Pós-evento');
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(3));
    expect(textosDa(screen.getAllByRole('table')[2])).toEqual(['Agradecer a família']);
    expect(addTemplate).toHaveBeenLastCalledWith(expect.objectContaining({ category_key: 'Pós-evento', sort_order: 7 }));
    // A etapa nova não abre vaga em ninguém: só a primeira ação nova gravou ordem.
    expect(updateTemplateOrder).toHaveBeenCalledTimes(1);
  });

  // A sequência do pacote não é propagada: nos eventos quem leva o prazo é o
  // banco (parte 5), só onde o buffet não mexeu no prazo, e lá a ação vai ao
  // lugar do prazo pelos prazos DAQUELE evento. Propagar a sequência levaria a
  // ação de lugar também onde o buffet ficou com o prazo dele (o evento ficava
  // 50, 20, 45, 45, fora da ordem de entrega).
  it('o prazo mudado leva a ação ao lugar novo no pacote, grava depois do prazo e não propaga a sequência', async () => {
    pacoteNoBanco = pacoteEmOrdem();
    const [comercial] = await abrirPacote();
    const prazo = within(comercial).getAllByRole('spinbutton')[3];
    fireEvent.change(prazo, { target: { value: '48' } });
    fireEvent.blur(prazo);

    // Ao sair do campo: a linha vai para depois da de 50.
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Confirmar o sinal', 'Enviar contrato', 'Visita ao salão',
    ]));
    // Os números que a etapa já tinha, trocados entre si.
    await waitFor(() => expect(updateTemplateOrder).toHaveBeenCalledWith([
      { id: 'c2', sort_order: 3 }, { id: 'c3', sort_order: 4 }, { id: 'c4', sort_order: 2 },
    ]));
    expect(updateTemplate).toHaveBeenCalledWith('c4', { days_to_delivery: 48 });
    expect(antesDe(updateTemplate, updateTemplateOrder)).toBe(true);
    // O prazo gravado desce pelo banco: as ações dos eventos e das operações ficam velhas.
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]));
    await assentar();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Confirmar o sinal', 'Enviar contrato', 'Visita ao salão',
    ]);
  });

  describe('a seta do cabeçalho em outra coluna conta como outra ordem, mesmo com a etapa por acaso em ordem de entrega', () => {
    // 50, 45, 20 em ordem alfabética: o "O que fazer" que o admin pede é a
    // mesma sequência da entrega, e não há nada a gravar.
    async function abrirEmOrdemAlfabetica() {
      pacoteNoBanco = [
        tpl('a1', 'Comercial', 1, 'Aprovar', 50),
        tpl('a2', 'Comercial', 2, 'Briefing', 45),
        tpl('a3', 'Comercial', 3, 'Cardápio', 20),
        tpl('p1', 'Pós-venda', 4, 'Pesquisa de satisfação', -5),
      ];
      const [comercial] = await abrirPacote();
      fireEvent.click(cabecalho(comercial, 'O que fazer'));
      await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
      expect(updateTemplateOrder).not.toHaveBeenCalled();
    }

    it('a ação nova vai para o fim, não entre Briefing e Cardápio', async () => {
      await abrirEmOrdemAlfabetica();
      fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
      await preencherAcaoNova('Degustação', '30', 'Adicionar');
      await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
        'Aprovar', 'Briefing', 'Cardápio', 'Degustação',
      ]));
      expect(addTemplate).toHaveBeenCalledWith(expect.objectContaining({ category_key: 'Comercial', sort_order: 4 }));
      expect(updateTemplateOrder).toHaveBeenCalledWith([{ id: 'p1', sort_order: 5 }]);
      expect(cabecalho(screen.getAllByRole('table')[0], 'O que fazer')).toHaveAttribute('aria-sort', 'ascending');
    });

    it('o prazo mudado não tira a linha do lugar', async () => {
      await abrirEmOrdemAlfabetica();
      const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[2];
      fireEvent.change(prazo, { target: { value: '48' } });
      fireEvent.blur(prazo);
      await waitFor(() => expect(updateTemplate).toHaveBeenCalledWith('a3', { days_to_delivery: 48 }));
      await assentar();
      expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Aprovar', 'Briefing', 'Cardápio']);
      expect(updateTemplateOrder).not.toHaveBeenCalled();
      expect(propagarOrdemPacote).toHaveBeenCalledTimes(1);
    });
  });

  it('a seta em "Entrega" crescente é a própria ordem de entrega: a regra continua valendo', async () => {
    pacoteNoBanco = pacoteEmOrdem();
    const [comercial] = await abrirPacote();
    fireEvent.click(cabecalho(comercial, 'Entrega'));
    await waitFor(() => expect(propagarOrdemPacote).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await preencherAcaoNova('Degustação', '30', 'Adicionar');
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Enviar contrato', 'Visita ao salão', 'Degustação', 'Confirmar o sinal',
    ]));
  });

  it('ação nova que a fila descarta (a gravação anterior falhou) avisa em vez de sumir calada', async () => {
    let recusar!: () => void;
    updateTemplateOrder.mockImplementationOnce(
      () => new Promise<void>((_, rejeitar) => { recusar = () => rejeitar(new Error('Sem permissão')); }),
    );
    const [fotos] = await abrirPacote();
    fireEvent.click(cabecalho(fotos, 'Entrega'));
    await waitFor(() => expect(updateTemplateOrder).toHaveBeenCalledTimes(1));
    // A ação nova entra na fila atrás do clique que ainda grava.
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await preencherAcaoNova('Escolher a louça', '10', 'Adicionar');
    recusar();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(ACAO_NOVA_DESCARTADA));
    await assentar();
    expect(addTemplate).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
  });

  // Parte 4: sem a pré-condição. Até a parte 3 a etapa fora de ordem segurava
  // a linha no lugar.
  it('o prazo mudado numa etapa fora de ordem leva a ação ao lugar do prazo mesmo assim, só no pacote', async () => {
    const [fotos] = await abrirPacote();
    // "Produção de fotos" é 5, 30, sem prazo: não está em ordem de entrega.
    // "Fotografar os pratos" passa de 5 para 10: continua vencendo depois da de 30.
    const prazo = within(fotos).getAllByRole('spinbutton')[0];
    fireEvent.change(prazo, { target: { value: '10' } });
    fireEvent.blur(prazo);
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Briefing do fotógrafo', 'Fotografar os pratos', 'Revisar as fotos',
    ]));
    expect(updateTemplate).toHaveBeenCalledWith('t1', { days_to_delivery: 10 });
    await waitFor(() => expect(updateTemplateOrder).toHaveBeenCalledWith([{ id: 't1', sort_order: 2 }, { id: 't2', sort_order: 1 }]));
    expect(antesDe(updateTemplate, updateTemplateOrder)).toBe(true);
    await assentar();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });

  it('o prazo mudado que já cabe onde a linha está não mexe em nada, mesmo fora de ordem', async () => {
    const [fotos] = await abrirPacote();
    // De 5 para 40: no topo, antes da de 30, que é o lugar do prazo novo.
    const prazo = within(fotos).getAllByRole('spinbutton')[0];
    fireEvent.change(prazo, { target: { value: '40' } });
    fireEvent.blur(prazo);
    await waitFor(() => expect(updateTemplate).toHaveBeenCalledWith('t1', { days_to_delivery: 40 }));
    await assentar();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Fotografar os pratos', 'Briefing do fotógrafo', 'Revisar as fotos']);
    expect(updateTemplateOrder).not.toHaveBeenCalled();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });

  it('prazo que o banco recusa não deixa a ação no lugar do prazo novo', async () => {
    updateTemplate.mockRejectedValueOnce(new Error('Sem permissão'));
    pacoteNoBanco = pacoteEmOrdem();
    const [comercial] = await abrirPacote();
    const prazo = within(comercial).getAllByRole('spinbutton')[3];
    fireEvent.change(prazo, { target: { value: '48' } });
    fireEvent.blur(prazo);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Fechar a data', 'Enviar contrato', 'Visita ao salão', 'Confirmar o sinal',
    ]));
    await assentar();
    expect(updateTemplateOrder).not.toHaveBeenCalled();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });
});

describe('Evento sugerido: a ação nova e o prazo mudado vão pelo prazo', () => {
  async function abrirNatal() {
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toHaveLength(3));
    const linhaNatal = screen.getAllByRole('row').find((tr) => tr.textContent?.includes('Natal'))!;
    fireEvent.click(within(linhaNatal).getByTitle('Editar evento e ações padrão'));
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
  }

  beforeEach(() => {
    acoesDaSugestao = [
      acaoSug('n1', 'Criação', 1, 'Aprovar a arte', 40),
      acaoSug('n2', 'Criação', 2, 'Montar o cardápio', 20),
      acaoSug('d1', 'Divulgação', 3, 'Postar no Instagram', 10),
    ];
  });

  it('o "i" da sequência diz a exceção inteira e quanto a seta dura', async () => {
    await abrirNatal();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre a sequência de ações' }));
    expect(await screen.findByText(
      /Só a etapa com a seta do cabeçalho em outra coluna, ou na entrega ao contrário, fica como está/,
    )).toBeInTheDocument();
    expect(screen.getByText(/A seta vale até recarregar a página ou sair desta tela/)).toBeInTheDocument();
  });

  it('o "i" da sequência diz o que chega aos calendários que já têm o evento (parte 5)', async () => {
    await abrirNatal();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre a sequência de ações' }));
    expect(await screen.findByText(/O que muda aqui chega também aos calendários que já têm este evento/)).toBeInTheDocument();
    expect(screen.getByText(/a ação nova entra em cada calendário no lugar do prazo dela/)).toBeInTheDocument();
    expect(screen.getByText(/texto, prazo e nome da etapa mudam onde o buffet não mexeu. Onde ele mudou, fica o dele/))
      .toBeInTheDocument();
    expect(screen.getByText(
      /a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem no responsável/,
    )).toBeInTheDocument();
    expect(screen.getByText(/a ordem das etapas é sempre a deste evento/)).toBeInTheDocument();
    // O que já passou sem nada pendente fica fora do conteúdo e da ordem (decisão do dono de 07/10/2026).
    expect(screen.getByText(
      /O calendário em que o evento já passou e não tem mais nada pendente não recebe ação nova nem mudança de texto, prazo, etapa ou ordem/,
    )).toBeInTheDocument();
    expect(screen.getByText(/A ação nova e o prazo mudado vão para o lugar do prazo mesmo ali/)).toBeInTheDocument();
    expect(screen.queryByText(/A ordem das ações só não muda/)).not.toBeInTheDocument();
    // O texto de antes ("valem para as próximas publicações deste evento") saiu.
    expect(screen.queryByText(/próximas publicações deste evento/)).not.toBeInTheDocument();
  });

  it('a ação nova entra pelo prazo, sem a propagação da ordem, e o aviso diz que ela chega aos calendários', async () => {
    await abrirNatal();
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await preencherAcaoNova('Revisar o texto', '30', 'Adicionar ação');

    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Aprovar a arte', 'Revisar o texto', 'Montar o cardápio',
    ]));
    expect(addSuggestedEventAction).toHaveBeenCalledWith(expect.objectContaining({
      category_key: 'Criação', what_to_do: 'Revisar o texto', days_to_delivery: 30, sort_order: 2,
    }));
    expect(updateSuggestedActionOrder).toHaveBeenCalledWith([{ id: 'n2', sort_order: 3 }, { id: 'd1', sort_order: 4 }]);
    expect(antesDe(updateSuggestedActionOrder, addSuggestedEventAction)).toBe(true);
    expect(toast.success).toHaveBeenCalledWith(
      'Ação adicionada em "Criação". Chega também aos calendários que já têm este evento.',
    );
    // O evento sugerido só alcança eventos: as ações das operações não mudam.
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA));
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes']);
    await assentar();
    expect(propagarOrdemSugestao).not.toHaveBeenCalled();
  });

  it('o prazo mudado leva a ação ao lugar novo no evento sugerido e não propaga a sequência', async () => {
    await abrirNatal();
    const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[1];
    fireEvent.change(prazo, { target: { value: '50' } });
    fireEvent.blur(prazo);

    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Montar o cardápio', 'Aprovar a arte']));
    await waitFor(() => expect(updateSuggestedActionOrder).toHaveBeenCalledWith([
      { id: 'n1', sort_order: 2 }, { id: 'n2', sort_order: 1 },
    ]));
    expect(updateSuggestedEventAction).toHaveBeenCalledWith('n2', { days_to_delivery: 50 });
    expect(antesDe(updateSuggestedEventAction, updateSuggestedActionOrder)).toBe(true);
    await assentar();
    expect(propagarOrdemSugestao).not.toHaveBeenCalled();
  });

  it('prazo que o banco recusa não deixa a ação no lugar do prazo novo', async () => {
    updateSuggestedEventAction.mockRejectedValueOnce(new Error('Sem permissão'));
    await abrirNatal();
    const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[1];
    fireEvent.change(prazo, { target: { value: '50' } });
    fireEvent.blur(prazo);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Aprovar a arte', 'Montar o cardápio']));
    await assentar();
    expect(updateSuggestedActionOrder).not.toHaveBeenCalled();
    expect(propagarOrdemSugestao).not.toHaveBeenCalled();
  });

  // Parte 4: a etapa fora de ordem não manda mais a nova para o fim, nem
  // segura a linha quando o prazo muda.
  describe('etapa fora de ordem (Criação 20, 40)', () => {
    beforeEach(() => {
      acoesDaSugestao = [
        acaoSug('n1', 'Criação', 1, 'Montar o cardápio', 20),
        acaoSug('n2', 'Criação', 2, 'Aprovar a arte', 40),
        acaoSug('d1', 'Divulgação', 3, 'Postar no Instagram', 10),
      ];
    });

    it('a ação nova entra pelo prazo mesmo assim', async () => {
      await abrirNatal();
      fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
      // 50 vence antes de todas: o topo, e não o fim da etapa.
      await preencherAcaoNova('Revisar o texto', '50', 'Adicionar ação');
      await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
        'Revisar o texto', 'Montar o cardápio', 'Aprovar a arte',
      ]));
      expect(addSuggestedEventAction).toHaveBeenCalledWith(expect.objectContaining({ category_key: 'Criação', sort_order: 1 }));
      expect(updateSuggestedActionOrder).toHaveBeenCalledWith([
        { id: 'n1', sort_order: 2 }, { id: 'n2', sort_order: 3 }, { id: 'd1', sort_order: 4 },
      ]);
      await assentar();
      expect(propagarOrdemSugestao).not.toHaveBeenCalled();
    });

    it('o prazo mudado leva a ação ao lugar do prazo mesmo assim, sem propagar a sequência', async () => {
      await abrirNatal();
      const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[0];
      // De 20 para 30: continua vencendo depois da de 40, vai para baixo dela.
      fireEvent.change(prazo, { target: { value: '30' } });
      fireEvent.blur(prazo);
      await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Aprovar a arte', 'Montar o cardápio']));
      await waitFor(() => expect(updateSuggestedActionOrder).toHaveBeenCalledWith([
        { id: 'n1', sort_order: 2 }, { id: 'n2', sort_order: 1 },
      ]));
      expect(updateSuggestedEventAction).toHaveBeenCalledWith('n1', { days_to_delivery: 30 });
      await assentar();
      expect(propagarOrdemSugestao).not.toHaveBeenCalled();
    });

    it('prazo que já cabe onde a linha está (20 para 45, no topo) não mexe em nada', async () => {
      await abrirNatal();
      const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[0];
      fireEvent.change(prazo, { target: { value: '45' } });
      fireEvent.blur(prazo);
      await waitFor(() => expect(updateSuggestedEventAction).toHaveBeenCalledWith('n1', { days_to_delivery: 45 }));
      await assentar();
      expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Montar o cardápio', 'Aprovar a arte']);
      expect(updateSuggestedActionOrder).not.toHaveBeenCalled();
      expect(propagarOrdemSugestao).not.toHaveBeenCalled();
    });
  });

  it('"Nova etapa" vai para o fim do evento, sem abrir vaga em ninguém', async () => {
    await abrirNatal();
    fireEvent.click(screen.getByRole('button', { name: /Nova etapa/ }));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.change(within(dialogo).getByLabelText('Escolher etapa...'), { target: { value: 'Pós-evento' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Adicionar etapa' }));

    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(3));
    expect(addSuggestedEventAction).toHaveBeenCalledWith(expect.objectContaining({
      category_key: 'Pós-evento', what_to_do: '', sort_order: 4,
    }));
    expect(updateSuggestedActionOrder).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[2])).toEqual(['']);
    await assentar();
    expect(propagarOrdemSugestao).not.toHaveBeenCalled();
  });
});

describe('Editar ações de eventos: a ação nova e o prazo mudado vão pelo prazo', () => {
  async function abrir() {
    comClient(<EditarAcoesEventosPage />);
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
    return screen.getAllByRole('table');
  }

  /** O campo de prazo da linha `i` da etapa, trocado como o admin faz: entra, digita, sai. */
  const trocarPrazo = (tabela: HTMLElement, i: number, valor: string) => {
    const prazo = within(tabela).getAllByRole('spinbutton')[i];
    fireEvent.focus(prazo);
    fireEvent.change(prazo, { target: { value: valor } });
    fireEvent.blur(prazo);
  };

  it('o caso do dono depois da renumeração: a nova nasce no fim da etapa e o prazo digitado a leva ao lugar no tipo', async () => {
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 10, 'ação teste', 50),
      opTpl('o2', 'Comercial', 20, 'Enviar contrato', 45),
      opTpl('o3', 'Comercial', 30, 'teste', 45),
      opTpl('o4', 'Comercial', 40, 'teste 2 ação', 20),
      opTpl('o5', 'Dia do evento', 50, 'Montagem', 0),
    ];
    await abrir();
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);

    // Nasce com o prazo da última e no fim da etapa. Com buraco entre a etapa
    // e a seguinte, usa um número do buraco: ninguém mais muda.
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'ação teste', 'Enviar contrato', 'teste', 'teste 2 ação', '',
    ]));
    expect(addTemplateDoTipo).toHaveBeenCalledWith(expect.objectContaining({
      tipo_key: 'social', bloco: 'Comercial', what_to_do: '', days_to_delivery: 20, sort_order: 45,
    }));
    expect(salvarOrdemDosTemplates).not.toHaveBeenCalled();
    const nova = (await addTemplateDoTipo.mock.results[0].value) as OperacaoTemplate;

    trocarPrazo(screen.getAllByRole('table')[0], 4, '30');
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'ação teste', 'Enviar contrato', 'teste', '', 'teste 2 ação',
    ]);
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledWith([
      { id: 'o4', sort_order: 45 }, { id: nova.id, sort_order: 40 },
    ]));
    expect(updateTemplateDoTipo).toHaveBeenCalledWith(nova.id, { days_to_delivery: 30 });
    expect(antesDe(updateTemplateDoTipo, salvarOrdemDosTemplates)).toBe(true);
    // A sequência do tipo não é propagada: nas operações abertas quem leva o
    // prazo e o lugar dele é o banco (parte 5).
    await assentar();
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    // A releitura (que libera a ordem guardada) traz a mesma ordem.
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'ação teste', 'Enviar contrato', 'teste', '', 'teste 2 ação',
    ]);
  });

  it('o caso do dono depois da migração: 50, 45, 45, 20 e o 20 vira 60, a ação sobe para o topo', async () => {
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 1, 'ação teste', 50),
      opTpl('o2', 'Comercial', 2, 'Enviar contrato', 45),
      opTpl('o3', 'Comercial', 3, 'teste', 45),
      opTpl('o4', 'Comercial', 4, 'teste 2 ação', 20),
      opTpl('o5', 'Pré-produção', 5, 'Fechar cardápio', 30),
    ];
    await abrir();
    trocarPrazo(screen.getAllByRole('table')[0], 3, '60');
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'teste 2 ação', 'ação teste', 'Enviar contrato', 'teste',
    ]);
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1));
    expect(salvarOrdemDosTemplates.mock.calls[0][0]).toEqual(expect.arrayContaining([
      { id: 'o4', sort_order: 1 }, { id: 'o1', sort_order: 2 }, { id: 'o2', sort_order: 3 }, { id: 'o3', sort_order: 4 },
    ]));
  });

  // Parte 4: até a parte 3 o prazo digitado não tirava a nova do fim, porque
  // a etapa já estava fora de ordem. Agora ele a leva ao lugar do prazo.
  it('a etapa como o dono viu (45, 45, 50, 20): a nova nasce no fim e o prazo digitado a leva ao lugar mesmo assim', async () => {
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 1, 'Enviar contrato', 45),
      opTpl('o2', 'Comercial', 4, 'teste', 45),
      opTpl('o3', 'Comercial', 5, 'ação teste', 50),
      opTpl('o4', 'Comercial', 6, 'teste 2 ação', 20),
      opTpl('o5', 'Dia do evento', 7, 'Montagem', 0),
    ];
    await abrir();
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    await waitFor(() => expect(addTemplateDoTipo).toHaveBeenCalledTimes(1));
    // Nasce com o prazo da última (20), que é o fim. Sem buraco depois da
    // etapa: a seguinte anda uma casa, antes de inserir.
    expect(addTemplateDoTipo).toHaveBeenCalledWith(expect.objectContaining({ sort_order: 7, days_to_delivery: 20 }));
    expect(salvarOrdemDosTemplates).toHaveBeenCalledWith([{ id: 'o5', sort_order: 8 }]);
    expect(antesDe(salvarOrdemDosTemplates, addTemplateDoTipo)).toBe(true);
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toHaveLength(5));
    const nova = (await addTemplateDoTipo.mock.results[0].value) as OperacaoTemplate;

    // 30: depois da de 50 (a última que vence antes) e antes da de 20.
    trocarPrazo(screen.getAllByRole('table')[0], 4, '30');
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Enviar contrato', 'teste', 'ação teste', '', 'teste 2 ação',
    ]);
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(2));
    expect(salvarOrdemDosTemplates).toHaveBeenLastCalledWith([
      { id: 'o4', sort_order: 7 }, { id: nova.id, sort_order: 6 },
    ]);
    expect(updateTemplateDoTipo).toHaveBeenCalledWith(nova.id, { days_to_delivery: 30 });
    await assentar();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual([
      'Enviar contrato', 'teste', 'ação teste', '', 'teste 2 ação',
    ]);
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });

  it('enquanto digita o prazo a linha não sai do lugar', async () => {
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 10, 'Fechar a data', 50),
      opTpl('o2', 'Comercial', 20, 'Confirmar o sinal', 20),
      opTpl('o3', 'Dia do evento', 30, 'Montagem', 0),
    ];
    const [comercial] = await abrir();
    const prazo = within(comercial).getAllByRole('spinbutton')[1];
    fireEvent.focus(prazo);
    fireEvent.change(prazo, { target: { value: '60' } });
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Fechar a data', 'Confirmar o sinal']);
    fireEvent.blur(prazo);
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Confirmar o sinal', 'Fechar a data']);
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1));
    await assentar();
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });

  it('prazo que o banco recusa não deixa a ação no lugar do prazo novo', async () => {
    updateTemplateDoTipo.mockRejectedValueOnce(new Error('Sem permissão'));
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 10, 'Fechar a data', 50),
      opTpl('o2', 'Comercial', 20, 'Confirmar o sinal', 20),
      opTpl('o3', 'Dia do evento', 30, 'Montagem', 0),
    ];
    const [comercial] = await abrir();
    trocarPrazo(comercial, 1, '60');
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Confirmar o sinal', 'Fechar a data']);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Fechar a data', 'Confirmar o sinal']));
    await assentar();
    expect(salvarOrdemDosTemplates).not.toHaveBeenCalled();
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });

  it('a seta em outra coluna conta como outra ordem: o prazo mudado não tira a linha do lugar', async () => {
    templatesDoTipo = [
      opTpl('o1', 'Comercial', 10, 'Aprovar', 50),
      opTpl('o2', 'Comercial', 20, 'Briefing', 20),
      opTpl('o3', 'Dia do evento', 30, 'Montagem', 0),
    ];
    const [comercial] = await abrir();
    fireEvent.click(cabecalho(comercial, 'O que fazer'));
    await waitFor(() => expect(propagarOrdemTipoOperacao).toHaveBeenCalledTimes(1));
    trocarPrazo(screen.getAllByRole('table')[0], 1, '60');
    await waitFor(() => expect(updateTemplateDoTipo).toHaveBeenCalledWith('o2', { days_to_delivery: 60 }));
    await assentar();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Aprovar', 'Briefing']);
    expect(salvarOrdemDosTemplates).not.toHaveBeenCalled();
  });

  it('"Nova etapa" vai para o fim do tipo, sem abrir vaga em ninguém', async () => {
    await abrir();
    fireEvent.click(screen.getByTitle('Nova etapa'));
    fireEvent.change(await screen.findByPlaceholderText(/Pré-produção/), { target: { value: 'Pós-evento' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(3));
    expect(addTemplateDoTipo).toHaveBeenCalledWith(expect.objectContaining({
      tipo_key: 'social', bloco: 'Pós-evento', what_to_do: '', days_to_delivery: null, sort_order: 31,
    }));
    expect(salvarOrdemDosTemplates).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[2])).toEqual(['']);
    await assentar();
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });

  it('ação nova que a fila descarta (a gravação anterior falhou) avisa em vez de sumir calada', async () => {
    let recusar!: () => void;
    salvarOrdemDosTemplates.mockImplementationOnce(
      () => new Promise<void>((_, rejeitar) => { recusar = () => rejeitar(new Error('Sem permissão')); }),
    );
    const [pre] = await abrir();
    fireEvent.click(cabecalho(pre, 'Entrega'));
    await waitFor(() => expect(salvarOrdemDosTemplates).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar ação' })[0]);
    recusar();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(ACAO_NOVA_DESCARTADA));
    await assentar();
    expect(addTemplateDoTipo).not.toHaveBeenCalled();
    expect(textosDa(screen.getAllByRole('table')[0])).toEqual(['Visita técnica', 'Contratar equipe']);
  });
});

// ── Parte 5: o que muda no modelo chega aos eventos que já existem ────────
//
// O dono criou "Teste" no Natal do admin e o Natal do buffet não mudou: "ele
// deveria seguir o que está no adm". Desde 20261006220000 o banco leva ação
// nova, texto, prazo, etapa, exclusão e a data do evento sugerido aos eventos
// e às operações que já existem. A tela: (1) diz isso nos "i", nos avisos e
// nas confirmações de excluir, com a regra do banco (some só a cópia pendente
// em que o buffet não mexeu; a iniciada, a concluída e a alterada ficam);
// (2) marca as consultas de ações como velhas depois de cada mudança, para o
// admin que sai daqui e abre um evento não ver a versão de antes; (3) não
// grava texto vazio no modelo (o vazio desceria às cópias e a lixeira da
// linha vazia as apagaria) e pede confirmação para excluir qualquer ação, a
// sem descrição também, porque ela também pode ter descido; (4) pergunta
// antes de mudar a data do evento sugerido; (5) a importação sozinha do
// pacote só usa a categoria gravada.

/** A confirmação aberta agora. */
const confirmacao = () => screen.findByRole('dialog');

// A ressalva da etapa excluída lista os quatro campos que o banco confere em
// modelo_desligar: o que o buffet preencheu numa coluna personalizada não
// segura a ação, e o "alterou" de antes prometia isso.
const RESSALVA_DA_ETAPA = 'As que o buffet criou, já iniciou ou concluiu ficam onde estão. '
  + 'Também ficam aquelas em que ele mexeu no texto, no prazo, na nota ou no responsável.';
const SEM_DESCRICAO = 'A ação precisa de uma descrição. Para tirar a ação, use a lixeira.';

describe('Parte 5, ações padrão: o que muda no pacote chega aos eventos que já existem', () => {
  it('o "i" diz o que desce, o que fica onde o buffet mexeu e que a exclusão é só do que está pendente', async () => {
    await abrirPacote();
    fireEvent.click(screen.getByRole('button', { name: 'Sobre o pacote' }));
    expect(await screen.findByText(
      /O que muda aqui chega também aos eventos que já seguem este pacote e às operações que o usam/,
    )).toBeInTheDocument();
    expect(screen.getByText(/a ação nova entra em cada evento no lugar do prazo dela/)).toBeInTheDocument();
    expect(screen.getByText(/texto, prazo e nome da etapa mudam onde o buffet não mexeu. Onde ele mudou, fica o dele/))
      .toBeInTheDocument();
    expect(screen.getByText(
      /a ação excluída some onde ainda está pendente e o buffet não mexeu no texto, no prazo, na nota nem no responsável/,
    )).toBeInTheDocument();
    expect(screen.getByText(/a ordem das etapas é sempre a do pacote/)).toBeInTheDocument();
    // O que já passou sem nada pendente fica fora do conteúdo e da ordem (decisão do dono de 07/10/2026).
    expect(screen.getByText(
      /O evento ou a operação que já passou e não tem mais nada pendente não recebe ação nova nem mudança de texto, prazo, etapa ou ordem/,
    )).toBeInTheDocument();
    expect(screen.getByText(/A ação nova e o prazo mudado vão para o lugar do prazo mesmo ali/)).toBeInTheDocument();
    expect(screen.queryByText(/A ordem das ações só não muda/)).not.toBeInTheDocument();
    // Os eventos vindos de um evento sugerido com ações próprias seguem o
    // evento sugerido (todos os de hoje): o "i" diz onde mudar.
    expect(screen.getByText(/O evento que veio de um evento sugerido com ações próprias segue o evento sugerido, não o pacote/))
      .toBeInTheDocument();
    // O que continua só para o que nasce depois: o valor padrão das colunas.
    expect(screen.getByText(/Trocar o valor padrão de uma coluna personalizada não muda o que já está nos eventos/))
      .toBeInTheDocument();
    // O texto de antes saiu.
    expect(screen.queryByText(/valem só para os/)).not.toBeInTheDocument();
  });

  it('excluir ação: a confirmação diz que some dos eventos onde está pendente e o que fica; confirmar apaga e marca as ações como velhas', async () => {
    await abrirPacote();
    fireEvent.click(screen.getAllByTitle('Excluir ação padrão')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      '"Fotografar os pratos" sai do pacote e some dos eventos e das operações que seguem este pacote onde ainda está pendente.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(
      /Onde o buffet já iniciou, concluiu ou mexeu nela \(texto, prazo, nota ou responsável\), a ação fica e deixa de seguir o pacote/,
    )).toBeInTheDocument();
    expect(within(dialogo).queryByText(/não são afetados/)).not.toBeInTheDocument();
    expect(deleteTemplate).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteTemplate).toHaveBeenCalledWith('t1'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Ação padrão excluída.'));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]));
  });

  it('excluir ação que o banco recusa avisa e não marca as ações como velhas', async () => {
    deleteTemplate.mockRejectedValueOnce(new Error('Sem permissão'));
    await abrirPacote();
    fireEvent.click(screen.getAllByTitle('Excluir ação padrão')[0]);
    fireEvent.click(within(await confirmacao()).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Sem permissão'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(chavesInvalidadas()).not.toContainEqual(['evento']);
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes']);
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes-todas']);
  });

  it('o cadeado conta eventos E operações (a soma do banco) e marca as ações das operações como velhas', async () => {
    const [fotos] = await abrirPacote();
    fireEvent.click(within(fotos).getAllByRole('switch')[0]);
    await waitFor(() => expect(propagarTravaDaAcao).toHaveBeenCalledWith(
      'datas', 'Principais', 'Produção de fotos', 'Fotografar os pratos', false, true,
    ));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      '"Fotografar os pratos" ficou travada também em 2 eventos e operações que já existem.',
    ));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]));
  });

  it('o cadeado que chega a uma cópia só usa o singular', async () => {
    propagarTravaDaAcao.mockResolvedValueOnce(1);
    const [fotos] = await abrirPacote();
    fireEvent.click(within(fotos).getAllByRole('switch')[0]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      '"Fotografar os pratos" ficou travada também em 1 evento ou operação que já existe.',
    ));
  });

  it('excluir etapa: a confirmação diz que as pendentes somem e as do buffet ficam; confirmar apaga e marca as ações como velhas', async () => {
    await abrirPacote();
    fireEvent.click(screen.getAllByTitle('Excluir etapa inteira')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'Todas as ações da etapa "Produção de fotos" saem do pacote e somem dos eventos e das operações que seguem este pacote onde ainda estão pendentes.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(RESSALVA_DA_ETAPA)).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteTemplateBlock).toHaveBeenCalledWith('datas', 'Principais', 'Produção de fotos'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Etapa excluída do pacote.'));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]));
  });

  it('texto mudado grava e marca as ações dos eventos e das operações como velhas', async () => {
    const [fotos] = await abrirPacote();
    const texto = within(fotos).getAllByRole('textbox')[0];
    fireEvent.change(texto, { target: { value: 'Fotografar os pratos de dia' } });
    fireEvent.blur(texto);
    await waitFor(() => expect(updateTemplate).toHaveBeenCalledWith('t1', { what_to_do: 'Fotografar os pratos de dia' }));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(
      expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]),
    ));
    // Nada de propagar a ordem por causa de um texto.
    await assentar();
    expect(propagarOrdemPacote).not.toHaveBeenCalled();
  });

  it('etapa renomeada grava e marca as ações como velhas (o banco renomeia onde ainda tem o nome antigo)', async () => {
    await abrirPacote();
    const etapa = screen.getAllByTitle('Renomear etapa')[0];
    fireEvent.focus(etapa);
    fireEvent.change(etapa, { target: { value: 'Fotos' } });
    fireEvent.keyDown(etapa, { key: 'Enter' });
    fireEvent.blur(etapa);
    await waitFor(() => expect(renameTemplateBlock).toHaveBeenCalledWith('datas', 'Principais', 'Produção de fotos', 'Fotos'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(
      expect.arrayContaining([...ACOES_DE_CAMPANHA, ...ACOES_DE_OPERACAO]),
    ));
  });
});

describe('Parte 5, evento sugerido: o que muda chega aos calendários que já têm o evento', () => {
  async function abrirNatal() {
    comClient(<GerenciarEventosPage />);
    await waitFor(() => expect(nomesDaLista()).toHaveLength(3));
    const linhaNatal = screen.getAllByRole('row').find((tr) => tr.textContent?.includes('Natal'))!;
    fireEvent.click(within(linhaNatal).getByTitle('Editar evento e ações padrão'));
  }

  it('a lixeira da ação pede confirmação, que diz que some dos calendários onde está pendente', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.click(screen.getAllByTitle('Excluir ação')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      '"Montar o cardápio" sai deste evento sugerido e some dos calendários que já têm este evento onde ainda está pendente.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(/a ação fica e deixa de seguir o evento sugerido/)).toBeInTheDocument();
    // Antes a lixeira apagava sem perguntar.
    expect(deleteSuggestedEventAction).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteSuggestedEventAction).toHaveBeenCalledWith('n1'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
    await waitFor(() => expect(screen.queryByDisplayValue('Montar o cardápio')).not.toBeInTheDocument());
  });

  it('cancelar a confirmação não apaga nada', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.click(screen.getAllByTitle('Excluir ação')[0]);
    fireEvent.click(within(await confirmacao()).getByRole('button', { name: 'Cancelar' }));
    await assentar();
    expect(deleteSuggestedEventAction).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Montar o cardápio')).toBeInTheDocument();
  });

  // A linha vazia da "Nova etapa" também pode ter descido: o publicar copia
  // todas as linhas para os calendários novos, e o banco liga a cópia pela
  // etapa e pelo texto vazio. Excluir apaga essas cópias pendentes.
  it('a ação sem texto (a linha que a "Nova etapa" cria) também pede confirmação e marca as ações como velhas', async () => {
    acoesDaSugestao = [...acoesDaSugestao, acaoSug('v1', 'Pós-evento', 3, '', null)];
    await abrirNatal();
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
    fireEvent.click(within(screen.getAllByRole('table')[1]).getByTitle('Excluir ação'));
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'A ação sem descrição sai deste evento sugerido e some dos calendários que já têm este evento onde ainda está pendente.',
    )).toBeInTheDocument();
    expect(within(dialogo).queryByText(/ainda não tinha chegado/)).not.toBeInTheDocument();
    expect(deleteSuggestedEventAction).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteSuggestedEventAction).toHaveBeenCalledWith('v1'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
  });

  it('texto apagado não grava vazio: o campo volta ao gravado e o aviso diz para usar a lixeira', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Montar o cardápio')).toBeInTheDocument());
    const texto = screen.getByDisplayValue('Montar o cardápio');
    fireEvent.change(texto, { target: { value: '   ' } });
    fireEvent.blur(texto);
    await assentar();
    expect(updateSuggestedEventAction).not.toHaveBeenCalled();
    expect(texto).toHaveValue('Montar o cardápio');
    expect(toast.error).toHaveBeenCalledWith(SEM_DESCRICAO);
    expect(chavesInvalidadas()).not.toContainEqual(['evento']);
  });

  it('texto mudado grava e marca as ações dos calendários como velhas (não as das operações)', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Montar o cardápio')).toBeInTheDocument());
    const texto = screen.getByDisplayValue('Montar o cardápio');
    fireEvent.change(texto, { target: { value: 'Montar o cardápio de Natal' } });
    fireEvent.blur(texto);
    await waitFor(() => expect(updateSuggestedEventAction).toHaveBeenCalledWith('n1', { what_to_do: 'Montar o cardápio de Natal' }));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes']);
  });

  it('prazo mudado grava e marca as ações dos calendários como velhas', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Montar o cardápio')).toBeInTheDocument());
    const prazo = within(screen.getAllByRole('table')[0]).getAllByRole('spinbutton')[0];
    fireEvent.change(prazo, { target: { value: '25' } });
    fireEvent.blur(prazo);
    await waitFor(() => expect(updateSuggestedEventAction).toHaveBeenCalledWith('n1', { days_to_delivery: 25 }));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
  });

  it('etapa renomeada grava e marca as ações dos calendários como velhas', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    const etapa = screen.getAllByTitle('Renomear etapa')[0];
    fireEvent.focus(etapa);
    fireEvent.change(etapa, { target: { value: 'Arte' } });
    fireEvent.keyDown(etapa, { key: 'Enter' });
    fireEvent.blur(etapa);
    await waitFor(() => expect(renameSuggestedBlock).toHaveBeenCalledWith('s-natal', 'Criação', 'Arte'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
  });

  it('excluir etapa: a confirmação diz que as pendentes somem dos calendários e as do buffet ficam', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.click(screen.getAllByTitle('Excluir etapa inteira')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'Todas as ações da etapa "Criação" saem deste evento sugerido e somem dos calendários que já têm este evento onde ainda estão pendentes.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(RESSALVA_DA_ETAPA)).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteSuggestedBlock).toHaveBeenCalledWith('s-natal', 'Criação'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA)));
  });

  it('salvar com a data nova: pergunta antes, o aviso diz que ela chega aos calendários e a lista e as ações ficam velhas', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.change(screen.getByDisplayValue('2026-12-25'), { target: { value: '2026-12-24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }));

    // A data muda os calendários de todos os buffets: nada grava antes do sim.
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'A data muda também nos calendários que já têm este evento e as entregas das ações são recalculadas por ela.',
    )).toBeInTheDocument();
    // O evento que já passou sem nada pendente fica na data dele (decisão do dono de 07/10/2026).
    expect(within(dialogo).getByText(
      'Onde o buffet trocou a data do evento ou já tem outro evento com este nome na data nova, fica a dele. '
      + 'O evento que já passou e não tem mais nada pendente também fica com a data dele.',
    )).toBeInTheDocument();
    expect(updateSuggestedEvent).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Salvar e mudar a data' }));

    await waitFor(() => expect(updateSuggestedEvent).toHaveBeenCalledWith('s-natal', expect.objectContaining({
      event_date: '2026-12-24',
    })));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Dados salvos. A data nova chega também aos calendários que já têm o evento, menos onde o buffet trocou a '
      + 'data, onde já tem outro evento com este nome na data nova e onde o evento já passou sem nada pendente.',
    ));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining([['eventos'], ...ACOES_DE_CAMPANHA]));

    // Salvar de novo sem trocar a data não diz que ela desceu outra vez.
    vi.mocked(toast.success).mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Dados salvos. Valem para as próximas publicações e para usuários novos.',
    ));
  });

  it('cancelar a pergunta da data não grava nada', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.change(screen.getByDisplayValue('2026-12-25'), { target: { value: '2026-12-24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }));
    fireEvent.click(within(await confirmacao()).getByRole('button', { name: 'Cancelar' }));
    await assentar();
    expect(updateSuggestedEvent).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(chavesInvalidadas()).not.toContainEqual(['eventos']);
  });

  it('salvar sem trocar a data: não pergunta, vale para as próximas publicações e as ações não ficam velhas', async () => {
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Aprovar a arte')).toBeInTheDocument());
    fireEvent.change(screen.getByDisplayValue('Natal'), { target: { value: 'Natal 2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar dados' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      'Dados salvos. Valem para as próximas publicações e para usuários novos.',
    ));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(chavesInvalidadas()).not.toContainEqual(['evento']);
    expect(chavesInvalidadas()).not.toContainEqual(['eventos']);
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes']);
  });

  it('o "i" de salvar os dados diz que a data desce e o resto vale para as próximas publicações', async () => {
    await abrirNatal();
    fireEvent.click(await screen.findByRole('button', { name: 'Sobre salvar os dados' }));
    expect(await screen.findByText(/A data nova chega também aos calendários que já têm este evento/)).toBeInTheDocument();
    // Sem vírgula antes do "e" (regra de escrita).
    expect(screen.getByText(/já têm este evento e as entregas das ações são recalculadas por ela/)).toBeInTheDocument();
    expect(screen.getByText(
      /Onde o buffet trocou a data do evento ou já tem outro evento com este nome na data nova, fica a dele/,
    )).toBeInTheDocument();
    expect(screen.getByText(/O evento que já passou e não tem mais nada pendente também fica com a data dele/)).toBeInTheDocument();
    expect(screen.getByText(/Nome, potencial, categoria e orientação valem para as próximas publicações/)).toBeInTheDocument();
    expect(screen.queryByText(/Calendários que já receberam o evento não mudam/)).not.toBeInTheDocument();
  });

  it('o pacote que não veio sozinho (erro do banco) avisa em vez de deixar a tela parada', async () => {
    acoesDaSugestao = [];
    importCategoryPackToSuggestion.mockRejectedValueOnce(new Error('canceling statement due to lock timeout'));
    await abrirNatal();
    await waitFor(() => expect(importCategoryPackToSuggestion).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Não foi possível trazer o pacote da categoria: canceling statement due to lock timeout',
    ));
  });

  it('o pacote que veio sozinho marca as ações como velhas (os calendários passam a seguir estas ações)', async () => {
    acoesDaSugestao = [];
    importCategoryPackToSuggestion.mockImplementationOnce(async () => {
      acoesDaSugestao = [acaoSug('i1', 'Criação', 1, 'Montar o cardápio', 20)];
      return 1;
    });
    await abrirNatal();
    await waitFor(() => expect(screen.getByDisplayValue('Montar o cardápio')).toBeInTheDocument());
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA));
    expect(toast.error).not.toHaveBeenCalled();
    // Não é rascunho: o aviso diz que as ações valem para os calendários.
    expect(toast.success).toHaveBeenCalledWith(
      '1 ação copiada do pacote da categoria. Vale também para os calendários que já têm este evento.',
    );
  });

  it('o botão "Importar pacote da categoria" diz que as ações valem para os calendários e marca as ações como velhas', async () => {
    acoesDaSugestao = [];
    await abrirNatal();
    // A importação sozinha achou o pacote vazio (0): o botão continua.
    await waitFor(() => expect(importCategoryPackToSuggestion).toHaveBeenCalledTimes(1));
    importCategoryPackToSuggestion.mockImplementationOnce(async () => {
      acoesDaSugestao = [acaoSug('i1', 'Criação', 1, 'Montar o cardápio', 20)];
      return 3;
    });
    fireEvent.click(screen.getByRole('button', { name: /Importar pacote da categoria/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(
      '3 ações copiadas do pacote da categoria. Valem também para os calendários que já têm este evento.',
    ));
    expect(toast.success).not.toHaveBeenCalledWith(expect.stringMatching(/Personalize/));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_CAMPANHA));
  });

  // Antes bastava escolher a subcategoria no seletor, sem "Salvar dados", e o
  // pacote dela ia para todos os calendários do evento sem o admin pedir.
  it('a importação sozinha só usa a categoria gravada: escolher no seletor não importa, o botão sim', async () => {
    acoesDaSugestao = [];
    vi.mocked(getSuggestedEventsAdmin).mockResolvedValueOnce([
      { ...SUGERIDOS[0], event_subcategory: null }, SUGERIDOS[1], SUGERIDOS[2],
    ]);
    await abrirNatal();
    expect(await screen.findByText(/e clique em "Importar pacote da categoria"/)).toBeInTheDocument();
    // O combobox não tira o nome do conteúdo: acha-se pelo texto do botão.
    fireEvent.click(screen.getByText('Subcategoria…').closest('button')!);
    fireEvent.click(await screen.findByRole('option', { name: 'Principais' }));
    // A escolha entrou no seletor (o botão já não diz "Subcategoria…").
    await waitFor(() => expect(screen.queryByText('Subcategoria…')).not.toBeInTheDocument());
    await assentar();
    expect(importCategoryPackToSuggestion).not.toHaveBeenCalled();
    expect(screen.queryByText(/Montando a sequência/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Importar pacote da categoria/ }));
    await waitFor(() => expect(importCategoryPackToSuggestion).toHaveBeenCalledWith(expect.objectContaining({
      id: 's-natal', event_category: 'datas', event_subcategory: 'Principais',
    })));
  });
});

describe('Parte 5, editar ações de eventos: o que muda no tipo chega às operações que já existem', () => {
  async function abrir() {
    comClient(<EditarAcoesEventosPage />);
    await waitFor(() => expect(screen.getAllByRole('table')).toHaveLength(2));
    return screen.getAllByRole('table');
  }

  it('excluir ação: a confirmação diz que some das operações onde está pendente; confirmar apaga e marca as ações das operações como velhas', async () => {
    await abrir();
    fireEvent.click(screen.getAllByTitle('Excluir ação padrão')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      '"Visita técnica" sai do padrão deste tipo e some das operações deste tipo onde ainda está pendente.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(/a ação fica e deixa de seguir o tipo/)).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteTemplateDoTipo).toHaveBeenCalledWith('o1'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_OPERACAO)));
    // O tipo de operação não alcança os eventos.
    expect(chavesInvalidadas()).not.toContainEqual(['evento']);
  });

  it('excluir etapa: a confirmação diz que as pendentes somem e as do buffet ficam', async () => {
    await abrir();
    fireEvent.click(screen.getAllByTitle('Excluir etapa inteira')[0]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'A etapa "Pré-produção" e todas as ações padrão dela saem deste tipo e somem das operações deste tipo onde ainda estão pendentes.',
    )).toBeInTheDocument();
    expect(within(dialogo).getByText(RESSALVA_DA_ETAPA)).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteBlocoDoTipo).toHaveBeenCalledWith('social', 'Pré-produção'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Etapa excluída'));
    expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_OPERACAO));
  });

  // A linha vazia também pode ter descido: criar a operação e "Aplicar ações
  // padrão" copiam todas as linhas do tipo, e o banco liga a cópia pela etapa
  // e pelo texto vazio. Hoje o tipo Social tem duas linhas assim.
  it('a ação sem descrição: a confirmação diz que ela some das operações onde ainda está pendente', async () => {
    templatesDoTipo = [...templatesDoTipo, opTpl('o9', 'Dia do evento', 40, '', null)];
    await abrir();
    fireEvent.click(within(screen.getAllByRole('table')[1]).getAllByTitle('Excluir ação padrão')[1]);
    const dialogo = await confirmacao();
    expect(within(dialogo).getByText(
      'A ação sem descrição sai do padrão deste tipo e some das operações deste tipo onde ainda está pendente.',
    )).toBeInTheDocument();
    expect(within(dialogo).queryByText(/ainda não tinha chegado/)).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(deleteTemplateDoTipo).toHaveBeenCalledWith('o9'));
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_OPERACAO)));
  });

  it('texto apagado não grava vazio: a gravação que esperava a folga sai e, ao sair do campo, volta o texto gravado', async () => {
    const [pre] = await abrir();
    const texto = within(pre).getAllByRole('textbox')[0];
    // Uma troca que ainda espera a folga e, logo depois, o campo vazio.
    fireEvent.change(texto, { target: { value: 'Visita' } });
    fireEvent.change(texto, { target: { value: '' } });
    await new Promise((r) => setTimeout(r, 800));
    expect(updateTemplateDoTipo).not.toHaveBeenCalled();
    fireEvent.blur(texto);
    await waitFor(() => expect(within(screen.getAllByRole('table')[0]).getAllByRole('textbox')[0]).toHaveValue('Visita técnica'));
    expect(toast.error).toHaveBeenCalledWith(SEM_DESCRICAO);
    expect(chavesInvalidadas()).not.toContainEqual(['operacao-acoes']);
  });

  it('texto gravado e depois apagado: volta o último texto que o banco aceitou, sem gravar o vazio', async () => {
    const [pre] = await abrir();
    const texto = within(pre).getAllByRole('textbox')[0];
    fireEvent.change(texto, { target: { value: 'Visita técnica ao salão' } });
    await waitFor(
      () => expect(updateTemplateDoTipo).toHaveBeenCalledWith('o1', { what_to_do: 'Visita técnica ao salão' }),
      { timeout: 2000 },
    );
    fireEvent.change(texto, { target: { value: '' } });
    fireEvent.blur(texto);
    await waitFor(() => expect(within(screen.getAllByRole('table')[0]).getAllByRole('textbox')[0])
      .toHaveValue('Visita técnica ao salão'));
    await new Promise((r) => setTimeout(r, 800));
    expect(updateTemplateDoTipo).not.toHaveBeenCalledWith('o1', { what_to_do: '' });
    expect(updateTemplateDoTipo).toHaveBeenCalledTimes(1);
  });

  it('a linha nova, que nunca teve texto, fica vazia ao sair do campo e sem aviso', async () => {
    templatesDoTipo = [...templatesDoTipo, opTpl('o9', 'Dia do evento', 40, '', null)];
    await abrir();
    const vazio = within(screen.getAllByRole('table')[1]).getAllByRole('textbox')[1];
    fireEvent.blur(vazio);
    await assentar();
    expect(vazio).toHaveValue('');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('texto mudado (grava com folga) marca as ações das operações como velhas', async () => {
    const [pre] = await abrir();
    fireEvent.change(within(pre).getAllByRole('textbox')[0], { target: { value: 'Visita técnica ao salão' } });
    await waitFor(
      () => expect(updateTemplateDoTipo).toHaveBeenCalledWith('o1', { what_to_do: 'Visita técnica ao salão' }),
      { timeout: 2000 },
    );
    await waitFor(() => expect(chavesInvalidadas()).toEqual(expect.arrayContaining(ACOES_DE_OPERACAO)));
    await assentar();
    expect(propagarOrdemTipoOperacao).not.toHaveBeenCalled();
  });
});
